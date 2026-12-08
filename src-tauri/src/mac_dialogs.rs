// FACET — macOS: az oldalak alert(), confirm() és prompt() ablakai.
//
// A WKWebView ezeket csak akkor mutatja meg, ha az alkalmazás „UI delegate”-je megvalósítja
// őket; különben az alert() semmit sem csinál, a confirm() mindig hamis, a prompt() null.
// Itt egy saját delegate-et teszünk a webnézetre, amely ezt a hármat natív macOS-ablakkal
// (NSAlert) kezeli, minden mást pedig továbbad a Tauri eredeti delegate-jének.

#![allow(unused_unsafe)]

use std::cell::RefCell;
use std::ffi::c_void;

use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, NSObject, NSObjectProtocol, ProtocolObject, Sel};
use objc2::{define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAlert, NSTextField, NSView};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use objc2_web_kit::{WKFrameInfo, WKUIDelegate, WKWebView};

/// Az NSAlert első gombjának válasza (NSAlertFirstButtonReturn).
const FIRST_BUTTON: isize = 1000;

pub struct Ivars {
    inner: Option<Retained<ProtocolObject<dyn WKUIDelegate>>>,
}

define_class!(
    // SAFETY: az NSObject-nek nincs külön alosztályozási követelménye, és nincs Drop.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "FacetDialogDelegate"]
    #[ivars = Ivars]
    pub struct FacetDialogDelegate;

    unsafe impl NSObjectProtocol for FacetDialogDelegate {}

    unsafe impl WKUIDelegate for FacetDialogDelegate {
        #[unsafe(method(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:))]
        fn alert(&self, _web_view: &WKWebView, message: &NSString, _frame: &WKFrameInfo, handler: &DynBlock<dyn Fn()>) {
            let alert = new_alert(self.mtm(), message);
            unsafe {
                alert.addButtonWithTitle(&NSString::from_str("OK"));
                alert.runModal();
            }
            handler.call(());
        }

        #[unsafe(method(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:))]
        fn confirm(&self, _web_view: &WKWebView, message: &NSString, _frame: &WKFrameInfo, handler: &DynBlock<dyn Fn(Bool)>) {
            let alert = new_alert(self.mtm(), message);
            let answer = unsafe {
                alert.addButtonWithTitle(&NSString::from_str("OK"));
                alert.addButtonWithTitle(&NSString::from_str("Mégse"));
                alert.runModal()
            };
            handler.call((Bool::new(answer == FIRST_BUTTON),));
        }

        #[unsafe(method(webView:runJavaScriptTextInputPanelWithPrompt:defaultText:initiatedByFrame:completionHandler:))]
        fn prompt(
            &self,
            _web_view: &WKWebView,
            prompt: &NSString,
            default_text: Option<&NSString>,
            _frame: &WKFrameInfo,
            handler: &DynBlock<dyn Fn(*mut NSString)>,
        ) {
            let mtm = self.mtm();
            let alert = new_alert(mtm, prompt);
            let empty = NSString::from_str("");
            let field = unsafe { NSTextField::textFieldWithString(default_text.unwrap_or(&empty), mtm) };
            let answer = unsafe {
                field.setFrame(NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(320.0, 24.0)));
                let view: &NSView = &field;
                alert.setAccessoryView(Some(view));
                alert.addButtonWithTitle(&NSString::from_str("OK"));
                alert.addButtonWithTitle(&NSString::from_str("Mégse"));
                alert.runModal()
            };
            if answer == FIRST_BUTTON {
                let value = unsafe { field.stringValue() };
                handler.call((Retained::as_ptr(&value) as *mut NSString,));
            } else {
                handler.call((std::ptr::null_mut(),));
            }
        }
    }

    impl FacetDialogDelegate {
        // Minden más delegate-üzenetet (új ablak, engedélykérés…) a Tauri eredeti delegate-je kap.
        #[unsafe(method(respondsToSelector:))]
        fn responds_to(&self, sel: Sel) -> bool {
            let mine: bool = unsafe { msg_send![super(self), respondsToSelector: sel] };
            mine || self.ivars().inner.as_ref().map(|i| i.respondsToSelector(sel)).unwrap_or(false)
        }

        #[unsafe(method(forwardingTargetForSelector:))]
        fn forwarding_target(&self, _sel: Sel) -> *mut AnyObject {
            match self.ivars().inner.as_ref() {
                Some(i) => Retained::as_ptr(i) as *mut AnyObject,
                None => std::ptr::null_mut(),
            }
        }
    }
);

fn new_alert(mtm: MainThreadMarker, message: &NSString) -> Retained<NSAlert> {
    let alert = NSAlert::new(mtm);
    unsafe {
        alert.setMessageText(&NSString::from_str("Az oldal üzenete"));
        alert.setInformativeText(message);
    }
    alert
}

thread_local! {
    // A WKWebView csak gyenge hivatkozást tart a delegate-re: itt tartjuk életben.
    static KEEP: RefCell<Vec<Retained<FacetDialogDelegate>>> = const { RefCell::new(Vec::new()) };
}

/// A delegate felrakása egy WKWebView-ra (a Tauri `with_webview` hívásából, a fő szálon).
pub fn install(webview: *mut c_void) {
    if webview.is_null() {
        return;
    }
    let Some(mtm) = MainThreadMarker::new() else { return };
    // SAFETY: macOS-en a Tauri a WKWebView mutatóját adja át.
    let wk: &WKWebView = unsafe { &*(webview as *const WKWebView) };
    let inner = unsafe { wk.UIDelegate() };
    let this = FacetDialogDelegate::alloc(mtm).set_ivars(Ivars { inner });
    let delegate: Retained<FacetDialogDelegate> = unsafe { msg_send![super(this), init] };
    unsafe { wk.setUIDelegate(Some(ProtocolObject::from_ref(&*delegate))) };
    KEEP.with(|k| k.borrow_mut().push(delegate));
}
