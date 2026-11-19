public func bridgeTrigger<GenericIntoRustString: IntoRustString>(_ event: GenericIntoRustString, _ payload: GenericIntoRustString) throws -> () {
    try { let val = __swift_bridge__$bridge_trigger({ let rustString = event.intoRustString(); rustString.isOwned = false; return rustString.ptr }(), { let rustString = payload.intoRustString(); rustString.isOwned = false; return rustString.ptr }()); switch val.tag { case __swift_bridge__$ResultVoidAndFFIResult$ResultOk: return case __swift_bridge__$ResultVoidAndFFIResult$ResultErr: throw val.payload.err.intoSwiftRepr() default: fatalError() } }()
}
@_cdecl("__swift_bridge__$NotificationPlugin$init_plugin")
func __swift_bridge__NotificationPlugin_init_plugin () -> UnsafeMutableRawPointer {
    Unmanaged.passRetained(NotificationPlugin()).toOpaque()
}

@_cdecl("__swift_bridge__$NotificationPlugin$show")
func __swift_bridge__NotificationPlugin_show (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, Int32) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().show(args: RustString(ptr: args))
            onSuccess(callbackWrapper, result)
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_show__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().show(args: RustString(ptr: args))
}

@_cdecl("__swift_bridge__$NotificationPlugin$requestPermissions")
func __swift_bridge__NotificationPlugin_requestPermissions (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().requestPermissions()
            onSuccess(callbackWrapper, { let rustString = result.intoRustString(); rustString.isOwned = false; return rustString.ptr }())
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_requestPermissions__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().requestPermissions()
}

@_cdecl("__swift_bridge__$NotificationPlugin$registerForPushNotifications")
func __swift_bridge__NotificationPlugin_registerForPushNotifications (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().registerForPushNotifications()
            onSuccess(callbackWrapper, { let rustString = result.intoRustString(); rustString.isOwned = false; return rustString.ptr }())
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_registerForPushNotifications__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().registerForPushNotifications()
}

@_cdecl("__swift_bridge__$NotificationPlugin$unregisterForPushNotifications")
func __swift_bridge__NotificationPlugin_unregisterForPushNotifications (_ this: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().unregisterForPushNotifications()
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_unregisterForPushNotifications__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().unregisterForPushNotifications()
}

@_cdecl("__swift_bridge__$NotificationPlugin$checkPermissions")
func __swift_bridge__NotificationPlugin_checkPermissions (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().checkPermissions()
            onSuccess(callbackWrapper, { let rustString = result.intoRustString(); rustString.isOwned = false; return rustString.ptr }())
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_checkPermissions__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().checkPermissions()
}

@_cdecl("__swift_bridge__$NotificationPlugin$cancel")
func __swift_bridge__NotificationPlugin_cancel (_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().cancel(args: RustString(ptr: args))
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_cancel__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().cancel(args: RustString(ptr: args))
}

@_cdecl("__swift_bridge__$NotificationPlugin$cancelAll")
func __swift_bridge__NotificationPlugin_cancelAll (_ this: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().cancelAll()
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_cancelAll__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().cancelAll()
}

@_cdecl("__swift_bridge__$NotificationPlugin$getPending")
func __swift_bridge__NotificationPlugin_getPending (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().getPending()
            onSuccess(callbackWrapper, { let rustString = result.intoRustString(); rustString.isOwned = false; return rustString.ptr }())
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_getPending__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().getPending()
}

@_cdecl("__swift_bridge__$NotificationPlugin$registerActionTypes")
func __swift_bridge__NotificationPlugin_registerActionTypes (_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().registerActionTypes(args: RustString(ptr: args))
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_registerActionTypes__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().registerActionTypes(args: RustString(ptr: args))
}

@_cdecl("__swift_bridge__$NotificationPlugin$removeActive")
func __swift_bridge__NotificationPlugin_removeActive (_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().removeActive(args: RustString(ptr: args))
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_removeActive__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().removeActive(args: RustString(ptr: args))
}

@_cdecl("__swift_bridge__$NotificationPlugin$removeAllActive")
func __swift_bridge__NotificationPlugin_removeAllActive (_ this: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().removeAllActive()
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_removeAllActive__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().removeAllActive()
}

@_cdecl("__swift_bridge__$NotificationPlugin$getActive")
func __swift_bridge__NotificationPlugin_getActive (_ callbackWrapper: UnsafeMutableRawPointer, _ onSuccess: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Void, _ onError: @escaping @convention(c) (UnsafeMutableRawPointer, __swift_bridge__$FFIResult) -> Void, _ this: UnsafeMutableRawPointer) {
    let __captures = __private__UncheckedSendable((callbackWrapper, onSuccess, onError, this))
    Task {
        let (callbackWrapper, onSuccess, onError, this) = __captures.value
        do {
            let result = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().getActive()
            onSuccess(callbackWrapper, { let rustString = result.intoRustString(); rustString.isOwned = false; return rustString.ptr }())
        } catch let error as FFIResult {
            onError(callbackWrapper, error.intoFfiRepr())
        }
    }
}
func __swift_bridge__NotificationPlugin_getActive__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _: FFIResult.Type) async throws(FFIResult) {
    _ = try await Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().getActive()
}

@_cdecl("__swift_bridge__$NotificationPlugin$setClickListenerActive")
func __swift_bridge__NotificationPlugin_setClickListenerActive (_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer) -> __swift_bridge__$ResultVoidAndFFIResult {
    do {
        try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().setClickListenerActive(args: RustString(ptr: args))
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultOk, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields())
    } catch let error {
        return __swift_bridge__$ResultVoidAndFFIResult(tag: __swift_bridge__$ResultVoidAndFFIResult$ResultErr, payload: __swift_bridge__$ResultVoidAndFFIResult$Fields(err: error.intoFfiRepr()))
    }
}
func __swift_bridge__NotificationPlugin_setClickListenerActive__TypedThrowsCheck(_ this: UnsafeMutableRawPointer, _ args: UnsafeMutableRawPointer, _: FFIResult.Type) throws(FFIResult) {
    _ = try Unmanaged<NotificationPlugin>.fromOpaque(this).takeUnretainedValue().setClickListenerActive(args: RustString(ptr: args))
}

public enum FFIResult {
    case Err(RustString)
}
extension FFIResult {
    func intoFfiRepr() -> __swift_bridge__$FFIResult {
        switch self {
            case FFIResult.Err(let _0):
                return __swift_bridge__$FFIResult(tag: __swift_bridge__$FFIResult$Err, payload: __swift_bridge__$FFIResultFields(Err: __swift_bridge__$FFIResult$FieldOfErr(_0: { let rustString = _0.intoRustString(); rustString.isOwned = false; return rustString.ptr }())))
        }
    }
}
extension __swift_bridge__$FFIResult {
    func intoSwiftRepr() -> FFIResult {
        switch self.tag {
            case __swift_bridge__$FFIResult$Err:
                return FFIResult.Err(RustString(ptr: self.payload.Err._0))
            default:
                fatalError("Unreachable")
        }
    }
}
extension __swift_bridge__$Option$FFIResult {
    @inline(__always)
    func intoSwiftRepr() -> Optional<FFIResult> {
        if self.is_some {
            return self.val.intoSwiftRepr()
        } else {
            return nil
        }
    }
    @inline(__always)
    static func fromSwiftRepr(_ val: Optional<FFIResult>) -> __swift_bridge__$Option$FFIResult {
        if let v = val {
            return __swift_bridge__$Option$FFIResult(is_some: true, val: v.intoFfiRepr())
        } else {
            return __swift_bridge__$Option$FFIResult(is_some: false, val: __swift_bridge__$FFIResult())
        }
    }
}

@_cdecl("__swift_bridge__$NotificationPlugin$_free")
func __swift_bridge__NotificationPlugin__free (ptr: UnsafeMutableRawPointer) {
    let _ = Unmanaged<NotificationPlugin>.fromOpaque(ptr).takeRetainedValue()
}
protocol __swift_bridge__IsSendable: Sendable {}
extension NotificationPlugin: __swift_bridge__IsSendable {}


