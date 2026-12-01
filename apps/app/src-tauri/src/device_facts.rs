//! [UI-113] ADR 232 decision 2: the facts the diagnostics' header and start line name, read by the shell, which alone can:
//! the app's build number and version as iOS runs it (`CFBundleVersion` and `CFBundleShortVersionString` in the
//! bundle's Info.plist: `npm run testflight` writes its commit count there; core tells a build without its own number by
//! its build number being the version), the system's version, and the hardware's model identifier ("iPhone18,2",
//! "Mac15,8", which names it exactly). On iOS and, ADR 242's amendment decision 5, on the Mac, whose log it heads too.

use std::ffi::{CStr, c_char, c_int, c_void};

use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2_foundation::NSString;

unsafe extern "C" {
    /// Darwin's `sysctlbyname(3)`: reads a named system value into `oldp`, its length through `oldlenp`.
    fn sysctlbyname(
        name: *const c_char,
        oldp: *mut c_void,
        oldlenp: *mut usize,
        newp: *mut c_void,
        newlen: usize,
    ) -> c_int;
}

/// The sysctl naming the hardware's model identifier: on iOS `hw.machine` ("iPhone18,2"); on the Mac `hw.model`
/// ("Mac15,8"), as its `hw.machine` names only the processor ("arm64").
#[cfg(target_os = "ios")]
const MODEL: &std::ffi::CStr = c"hw.machine";
#[cfg(target_os = "macos")]
const MODEL: &std::ffi::CStr = c"hw.model";

/// The hardware's model identifier (`MODEL`), or why it couldn't be read.
fn model() -> Result<String, String> {
    let name = MODEL;
    let mut len: usize = 0;
    // SAFETY: a null buffer asks only for the length, written through `len`.
    if unsafe { sysctlbyname(name.as_ptr(), std::ptr::null_mut(), &mut len, std::ptr::null_mut(), 0) } != 0 {
        return Err("the model's length couldn't be read".into());
    }
    let mut buf = vec![0u8; len];
    // SAFETY: `buf` holds `len` bytes, the length the call just gave; it writes a NUL-terminated string into it.
    if unsafe {
        sysctlbyname(
            name.as_ptr(),
            buf.as_mut_ptr().cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    } != 0
    {
        return Err("the model couldn't be read".into());
    }
    CStr::from_bytes_until_nul(&buf)
        .map(|s| s.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// The system's version as Foundation words it ("Version 27.2.1 (Build 24B156)"), which core reads.
fn system() -> String {
    // SAFETY: NSProcessInfo is always registered on iOS and macOS; `processInfo` and `operatingSystemVersionString` are its
    // documented getters, the second returning an NSString, safe from any thread.
    unsafe {
        let class = AnyClass::get(c"NSProcessInfo").expect("NSProcessInfo exists on Apple's systems");
        let info: *mut AnyObject = objc2::msg_send![class, processInfo];
        let text: *mut NSString = objc2::msg_send![info, operatingSystemVersionString];
        (*text).to_string()
    }
}

/// A text value of the app's Info.plist as the system runs it (`CFBundleVersion`), or none when it is absent or not text.
fn info_text(key: &str) -> Option<String> {
    let key = NSString::from_str(key);
    // SAFETY: NSBundle and NSString are always registered on iOS and macOS; `mainBundle` and `objectForInfoDictionaryKey:` are
    // NSBundle's documented getters (the second answering an object or nil), and `isKindOfClass:` is NSObject's; the
    // value is read as an NSString only after it says it is one.
    unsafe {
        let bundle_class = AnyClass::get(c"NSBundle").expect("NSBundle exists on Apple's systems");
        let string_class = AnyClass::get(c"NSString").expect("NSString exists on Apple's systems");
        let bundle: *mut AnyObject = objc2::msg_send![bundle_class, mainBundle];
        let value: *mut AnyObject = objc2::msg_send![bundle, objectForInfoDictionaryKey: &*key];
        if value.is_null() {
            return None;
        }
        let is_text: Bool = objc2::msg_send![value, isKindOfClass: string_class];
        is_text.as_bool().then(|| (*value.cast::<NSString>()).to_string())
    }
}

/// [UI-113] The system (`ios`, `macos`), the build number and version it runs the app as, its version and the model, as JSON
/// for core's reader; a
/// model that couldn't be read says why.
#[tauri::command]
pub fn device_facts() -> serde_json::Value {
    serde_json::json!({
        "os": std::env::consts::OS,
        "build": info_text("CFBundleVersion"),
        "version": info_text("CFBundleShortVersionString"),
        "system": system(),
        "model": model().unwrap_or_else(|e| format!("unknown: {e}")),
    })
}
