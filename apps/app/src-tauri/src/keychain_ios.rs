//! [SYNC-21] ADR 208 (Q135): the recovery phrase's Keychain item on iOS, over the Security framework itself, since
//! `keyring` sets no accessibility. The item is readable once the device has been unlocked after a restart
//! (`kSecAttrAccessibleAfterFirstUnlock`), so iOS waking the app while the device is locked can open the account; not
//! limited to this device, so an encrypted backup carries it to a device restored from it; never synchronizable, so
//! iCloud's Keychain never holds it. A generic password named by service and account, as `keyring` stored it, so an
//! item an earlier version kept is found, and rewritten to this accessibility when it is next read.
//! Not security-framework's `set_generic_password_options`: on an existing item it puts the accessibility into the
//! search rather than the update, so it can't rewrite an earlier item, and it can't read the accessibility back.
//! A rewrite that fails is an error like any other: the launch stops with it rather than open on an item a wake while
//! locked couldn't read (rule 6); a read that succeeded means the device is unlocked, where an update succeeds.
use core_foundation::base::{CFType, TCFType};
use core_foundation::base::{CFTypeRef, OSStatus};
use core_foundation::boolean::CFBoolean;
use core_foundation::data::CFData;
use core_foundation::dictionary::CFDictionary;
use core_foundation::string::CFString;
use core_foundation::string::CFStringRef;
use security_framework_sys::access_control::kSecAttrAccessibleAfterFirstUnlock;
use security_framework_sys::base::{errSecDuplicateItem, errSecItemNotFound, errSecSuccess};
use security_framework_sys::item::{
    kSecAttrAccount, kSecAttrService, kSecClass, kSecClassGenericPassword, kSecReturnAttributes, kSecReturnData,
    kSecValueData,
};
use security_framework_sys::keychain_item::{SecItemAdd, SecItemCopyMatching, SecItemDelete, SecItemUpdate};

// The attribute's key, which security-framework-sys 2.17 doesn't declare.
#[link(name = "Security", kind = "framework")]
unsafe extern "C" {
    static kSecAttrAccessible: CFStringRef;
}

type Pairs = Vec<(CFString, CFType)>;

/// A Security framework constant, which lives as long as the process.
fn constant(name: CFStringRef) -> CFString {
    // SAFETY: the framework's own constant strings, never released.
    unsafe { CFString::wrap_under_get_rule(name) }
}

/// The search for this item: a generic password, by service and account.
fn item(service: &str, account: &str) -> Pairs {
    // SAFETY: reading the framework's constants.
    unsafe {
        vec![
            (constant(kSecClass), constant(kSecClassGenericPassword).into_CFType()),
            (constant(kSecAttrService), CFString::new(service).into_CFType()),
            (constant(kSecAttrAccount), CFString::new(account).into_CFType()),
        ]
    }
}

/// The accessibility every item of ours carries.
fn readable_after_first_unlock() -> (CFString, CFType) {
    // SAFETY: reading the framework's constants.
    unsafe {
        (
            constant(kSecAttrAccessible),
            constant(kSecAttrAccessibleAfterFirstUnlock).into_CFType(),
        )
    }
}

fn dictionary(pairs: &Pairs) -> CFDictionary<CFString, CFType> {
    CFDictionary::from_CFType_pairs(pairs)
}

fn check(status: OSStatus) -> Result<(), String> {
    if status == errSecSuccess {
        Ok(())
    } else {
        Err(security_framework::base::Error::from_code(status).to_string())
    }
}

fn update(service: &str, account: &str, changes: Pairs) -> Result<(), String> {
    // SAFETY: two dictionaries that live across the call.
    check(unsafe {
        SecItemUpdate(
            dictionary(&item(service, account)).as_concrete_TypeRef(),
            dictionary(&changes).as_concrete_TypeRef(),
        )
    })
}

/// The kept phrase, or none when the Keychain holds none; any other failure is an error, never none.
pub fn read(service: &str, account: &str) -> Result<Option<String>, String> {
    let mut search = item(service, account);
    search.push((
        constant(unsafe { kSecReturnData }),
        CFBoolean::true_value().into_CFType(),
    ));
    search.push((
        constant(unsafe { kSecReturnAttributes }),
        CFBoolean::true_value().into_CFType(),
    ));
    let mut found: CFTypeRef = std::ptr::null();
    // SAFETY: the search lives across the call; `found` receives a copy we own.
    let status = unsafe { SecItemCopyMatching(dictionary(&search).as_concrete_TypeRef(), &mut found) };
    if status == errSecItemNotFound {
        return Ok(None);
    }
    check(status)?;
    // SAFETY: a copy (the create rule), released when dropped; its type is checked before it is read.
    let found = unsafe { CFType::wrap_under_create_rule(found) };
    let attributes = found
        .downcast_into::<CFDictionary>()
        .ok_or("the Keychain returned the phrase's item in an unknown form")?;
    // SAFETY: the dictionary's keys and values are CF objects, as SecItemCopyMatching returns them.
    let attributes = unsafe { CFDictionary::<CFString, CFType>::wrap_under_get_rule(attributes.as_concrete_TypeRef()) };
    let data = attributes
        .find(constant(unsafe { kSecValueData }))
        .and_then(|value| value.downcast::<CFData>())
        .ok_or("the Keychain's item holds no phrase")?;
    let phrase = String::from_utf8(data.bytes().to_vec()).map_err(|e| e.to_string())?;
    let (key, wanted) = readable_after_first_unlock();
    if attributes.find(&key).map(|held| held.as_CFType()) != Some(wanted.clone()) {
        update(service, account, vec![(key, wanted)])?;
    }
    Ok(Some(phrase))
}

/// Keeps the phrase in place of any kept before, readable after the first unlock.
pub fn keep(service: &str, account: &str, phrase: &str) -> Result<(), String> {
    let value = (
        constant(unsafe { kSecValueData }),
        CFData::from_buffer(phrase.as_bytes()).into_CFType(),
    );
    let mut added = item(service, account);
    added.push(readable_after_first_unlock());
    added.push(value.clone());
    // SAFETY: the attributes live across the call; no result is asked for.
    let status = unsafe { SecItemAdd(dictionary(&added).as_concrete_TypeRef(), std::ptr::null_mut()) };
    if status == errSecDuplicateItem {
        return update(service, account, vec![readable_after_first_unlock(), value]);
    }
    check(status)
}

/// Forgets the phrase; none kept is fine.
pub fn forget(service: &str, account: &str) -> Result<(), String> {
    // SAFETY: the search lives across the call.
    let status = unsafe { SecItemDelete(dictionary(&item(service, account)).as_concrete_TypeRef()) };
    if status == errSecItemNotFound {
        Ok(())
    } else {
        check(status)
    }
}
