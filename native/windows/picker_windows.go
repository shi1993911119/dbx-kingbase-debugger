package main

import (
	"runtime"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

// OPENFILENAMEW for the native single-file dialog (commdlg.h).
type openFileName struct {
	size                         uint32
	owner, instance              uintptr
	filter, customFilter         *uint16
	maxCustomFilter, filterIndex uint32
	file                         *uint16
	maxFile                      uint32
	fileTitle                    *uint16
	maxFileTitle                 uint32
	initialDir, title            *uint16
	flags                        uint32
	fileOffset, fileExtension    uint16
	defaultExt                   *uint16
	customData, hook             uintptr
	template                     *uint16
	reserved                     uintptr
	reservedFlags, flagsEx       uint32
}

func pickJDBC() map[string]any {
	// CommDlgExtendedError must run on the same thread as the dialog.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	dialog := syscall.NewLazyDLL("comdlg32.dll")
	filter := utf16.Encode([]rune("Kingbase JDBC (*.jar)\x00*.jar\x00\x00"))
	title, _ := syscall.UTF16PtrFromString("选择 Kingbase JDBC 驱动文件")
	file := make([]uint16, 32768)
	const hideReadOnly, noChangeDir, pathMustExist, fileMustExist = 4, 8, 0x800, 0x1000
	const explorer, dontAddToRecent = 0x80000, 0x2000000
	options := openFileName{
		size: uint32(unsafe.Sizeof(openFileName{})), filter: &filter[0], filterIndex: 1,
		file: &file[0], maxFile: uint32(len(file)), title: title,
		flags: hideReadOnly | noChangeDir | pathMustExist | fileMustExist | explorer | dontAddToRecent,
	}
	ok, _, _ := dialog.NewProc("GetOpenFileNameW").Call(uintptr(unsafe.Pointer(&options)))
	runtime.KeepAlive(options)
	if ok == 0 {
		code, _, _ := dialog.NewProc("CommDlgExtendedError").Call()
		if code != 0 {
			return status(syscall.Errno(code))
		}
		return map[string]any{"path": nil}
	}
	return map[string]any{"path": syscall.UTF16ToString(file)}
}
