//! [UI-113] ADR 232 decision 2: the facts the diagnostics' header and start line name, read by the shell, which alone can:
//! the build number the build was given (`bundle.iOS.bundleVersion`, which iOS reads as `CFBundleVersion`: `npm run
//! testflight`'s commit count; none in another build), the
//! system's version, and the hardware's model identifier ("iPhone18,2", which names it exactly).

use std::ffi::{CStr, c_char, c_int, c_void};

use objc2::runtime::{AnyClass, AnyObject};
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

/// The hardware's model identifier (`hw.machine`), or why it couldn't be read.
fn model() -> Result<String, String> {
    let name = c"hw.machine";
    let mut len: usize = 0;
    // SAFETY: a null buffer asks only for the length, written through `len`.
    if unsafe { sysctlbyname(name.as_ptr(), std::ptr::null_mut(), &mut len, std::ptr::null_mut(), 0) } != 0 {
        return Err("hw.machine's length couldn't be read".into());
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
        return Err("hw.machine couldn't be read".into());
    }
    CStr::from_bytes_until_nul(&buf)
        .map(|s| s.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// The system's version as Foundation words it ("Version 27.2.1 (Build 24B156)"), which core reads.
fn system() -> String {
    // SAFETY: NSProcessInfo is always registered on iOS; `processInfo` and `operatingSystemVersionString` are its
    // documented getters, the second returning an NSString, safe from any thread.
    unsafe {
        let class = AnyClass::get(c"NSProcessInfo").expect("NSProcessInfo exists on iOS");
        let info: *mut AnyObject = objc2::msg_send![class, processInfo];
        let text: *mut NSString = objc2::msg_send![info, operatingSystemVersionString];
        (*text).to_string()
    }
}

/// [UI-113] The build, the system and the model, as JSON for core's reader; a model that couldn't be read says why.
#[tauri::command]
pub fn device_facts(app: tauri::AppHandle) -> serde_json::Value {
    let build = app.config().bundle.ios.bundle_version.clone();
    serde_json::json!({ "build": build, "system": system(), "model": model().unwrap_or_else(|e| format!("unknown: {e}")) })
}
