using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Pipes;
using System.Management;
using System.Runtime;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;
using Microsoft.Win32;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace NexusWinBridge
{
    internal static class Native
    {
        [DllImport("shcore.dll")]
        public static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        public static extern bool GetCursorInfo(out CURSORINFO pci);

        [DllImport("user32.dll")]
        public static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyHeight, int istepIfAniCur, IntPtr hbrFlickerFreeDraw, int diFlags);

        [DllImport("user32.dll")]
        public static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);

        [DllImport("gdi32.dll")]
        public static extern bool DeleteObject(IntPtr hObject);

        [DllImport("user32.dll")]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern bool BitBlt(IntPtr hdcDest, int xDest, int yDest, int width, int height, IntPtr hdcSrc, int xSrc, int ySrc, uint rop);

        [DllImport("user32.dll")]
        public static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [StructLayout(LayoutKind.Sequential)]
        public struct SECURITY_ATTRIBUTES
        {
            public int nLength;
            public IntPtr lpSecurityDescriptor;
            [MarshalAs(UnmanagedType.Bool)]
            public bool bInheritHandle;
        }

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(
            string StringSecurityDescriptor,
            uint StringSDRevision,
            out IntPtr SecurityDescriptor,
            out uint SecurityDescriptorSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr LocalFree(IntPtr hMem);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr OpenMutexW(uint dwDesiredAccess, bool bInheritHandle, string lpName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateEventW(IntPtr lpEventAttributes, bool bManualReset, bool bInitialState, string lpName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateEventW(ref SECURITY_ATTRIBUTES lpEventAttributes, bool bManualReset, bool bInitialState, string lpName);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr OpenEventW(uint dwDesiredAccess, bool bInheritHandle, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetEvent(IntPtr hEvent);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr OpenFileMappingW(uint dwDesiredAccess, bool bInheritHandle, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr MapViewOfFile(IntPtr hFileMappingObject, uint dwDesiredAccess, uint dwFileOffsetHigh, uint dwFileOffsetLow, UIntPtr dwNumberOfBytesToMap);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool UnmapViewOfFile(IntPtr lpBaseAddress);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool ReleaseMutex(IntPtr hMutex);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("mfplat.dll", ExactSpelling = true)]
        public static extern int MFStartup(uint version, uint dwFlags);

        [DllImport("mfplat.dll", ExactSpelling = true)]
        public static extern int MFShutdown();

        [DllImport("mfsensorgroup.dll", ExactSpelling = true)]
        public static extern int MFIsVirtualCameraTypeSupported(int type, [MarshalAs(UnmanagedType.Bool)] out bool supported);

        [DllImport("mfsensorgroup.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        public static extern int MFCreateVirtualCamera(
            int type,
            int lifetime,
            int access,
            [MarshalAs(UnmanagedType.LPWStr)] string friendlyName,
            [MarshalAs(UnmanagedType.LPWStr)] string sourceId,
            IntPtr categories,
            uint categoryCount,
            out IntPtr virtualCamera);

        public const uint SRCCOPY_CAPTUREBLT = 0x40CC0020;
        public const uint SRCCOPY_ONLY = 0x00CC0020;

        [DllImport("user32.dll")]
        public static extern bool LockWorkStation();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool OpenClipboard(IntPtr hWndNewOwner);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool CloseClipboard();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool EmptyClipboard();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool IsClipboardFormatAvailable(uint format);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr GetClipboardData(uint uFormat);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalAlloc(uint uFlags, UIntPtr dwBytes);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalLock(IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GlobalUnlock(IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalFree(IntPtr hMem);

        public const uint CF_TEXT = 1;
        public const uint CF_OEMTEXT = 7;
        public const uint CF_UNICODETEXT = 13;
        public const uint GMEM_MOVEABLE = 0x0002;

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr GetThreadDesktop(uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool GetUserObjectInformationW(IntPtr hObj, int nIndex, byte[] pvInfo, int nLength, out int lpnLengthNeeded);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowTextLengthW(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern bool PostMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr FindWindowExW(IntPtr hWndParent, IntPtr hWndChildAfter, string lpszClass, string lpszWindow);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        public static extern IntPtr GetWindowLongPtrW(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        public static extern IntPtr SetWindowLongPtrW(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool BringWindowToTop(IntPtr hWnd);

        public const int GWL_EXSTYLE = -20;
        public const long WS_EX_NOACTIVATE = 0x08000000L;
        public const int SW_RESTORE = 9;
        public const int SW_SHOWNOACTIVATE = 4;
        public const int SW_SHOWMINNOACTIVE = 7;
        public static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public const uint SWP_NOOWNERZORDER = 0x0200;
        public const uint WM_MOUSEMOVE = 0x0200;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_LBUTTONUP = 0x0202;
        public const uint WM_CHAR = 0x0102;
        public const int MK_LBUTTON = 0x0001;

        public delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        public static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        public static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll")]
        public static extern uint GetCurrentThreadId();

        [DllImport("kernel32.dll")]
        public static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

        public const int WH_KEYBOARD_LL = 13;
        public const int WM_KEYDOWN = 0x0100;
        public const int WM_KEYUP = 0x0101;
        public const int WM_SYSKEYDOWN = 0x0104;
        public const int WM_SYSKEYUP = 0x0105;
        public const uint WM_QUIT = 0x0012;
        public const uint LLKHF_INJECTED = 0x00000010;

        [StructLayout(LayoutKind.Sequential)]
        public struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GetSystemTimes(out FILETIME idleTime, out FILETIME kernelTime, out FILETIME userTime);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

        public const int SM_XVIRTUALSCREEN = 76;
        public const int SM_YVIRTUALSCREEN = 77;
        public const int SM_CXVIRTUALSCREEN = 78;
        public const int SM_CYVIRTUALSCREEN = 79;

        public const int CURSOR_SHOWING = 0x00000001;
        public const int DI_NORMAL = 0x0003;

        public const uint INPUT_MOUSE = 0;
        public const uint INPUT_KEYBOARD = 1;

        public const uint MOUSEEVENTF_MOVE = 0x0001;
        public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        public const uint MOUSEEVENTF_LEFTUP = 0x0004;
        public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        public const uint MOUSEEVENTF_WHEEL = 0x0800;
        public const uint MOUSEEVENTF_HWHEEL = 0x01000;
        public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

        public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint KEYEVENTF_UNICODE = 0x0004;

        [StructLayout(LayoutKind.Sequential)]
        public struct FILETIME
        {
            public uint dwLowDateTime;
            public uint dwHighDateTime;
            public ulong ToUInt64() { return ((ulong)dwHighDateTime << 32) | dwLowDateTime; }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MEMORYSTATUSEX
        {
            public uint dwLength;
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int x; public int y; }

        [StructLayout(LayoutKind.Sequential)]
        public struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct ICONINFO
        {
            public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT
        {
            public uint type;
            public InputUnion U;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }
    }

    // ==================== CORE AUDIO COM INTEROP ====================
    internal static class CoreAudio
    {
        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumeratorComObject { }

        [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            int NotImpl1();
            [PreserveSig]
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
        }

        [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            [PreserveSig]
            int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioEndpointVolume
        {
            int RegisterControlChangeNotify(IntPtr pNotify);
            int UnregisterControlChangeNotify(IntPtr pNotify);
            int GetChannelCount(out int pnChannelCount);
            int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
            int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
            int GetMasterVolumeLevel(out float pfLevelDB);
            int GetMasterVolumeLevelScalar(out float pfLevel);
            int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
            int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
            int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
            int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
            int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
            int GetMute(out bool pbMute);
        }

        [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioMeterInformation
        {
            [PreserveSig]
            int GetPeakValue(out float pfPeak);
        }

        [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionManager2
        {
            [PreserveSig] int GetAudioSessionControl(IntPtr AudioSessionGuid, uint StreamFlags, out IntPtr SessionControl);
            [PreserveSig] int GetSimpleAudioVolume(IntPtr AudioSessionGuid, uint StreamFlags, out IntPtr AudioVolume);
            [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
        }

        [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionEnumerator
        {
            [PreserveSig] int GetCount(out int SessionCount);
            [PreserveSig] int GetSession(int SessionIndex, out IAudioSessionControl2 Session);
        }

        [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionControl2
        {
            // IAudioSessionControl (slots 3..11)
            [PreserveSig] int GetState(out int pRetVal);
            [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig] int GetGroupingParam(out Guid pRetVal);
            [PreserveSig] int SetGroupingParam(ref Guid Override, ref Guid EventContext);
            [PreserveSig] int RegisterAudioSessionNotification(IntPtr NewNotifications);
            [PreserveSig] int UnregisterAudioSessionNotification(IntPtr NewNotifications);
            // IAudioSessionControl2 (slots 12..16)
            [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int GetProcessId(out uint pRetVal);
            [PreserveSig] int IsSystemSoundsSession();
            [PreserveSig] int SetDuckingPreference(bool optOut);
        }

        [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISimpleAudioVolume
        {
            [PreserveSig] int SetMasterVolume(float fLevel, ref Guid EventContext);
            [PreserveSig] int GetMasterVolume(out float pfLevel);
            [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid EventContext);
            [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        private static readonly object _lock = new object();
        private static IAudioEndpointVolume _vol;
        private static IAudioMeterInformation _meter;
        private static IAudioSessionManager2 _sessMgr;

        private static void EnsureInterfaces()
        {
            if (_vol != null && _meter != null && _sessMgr != null) return;
            ReleaseInterfaces();
            IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            IMMDevice device;
            int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device); // eRender = 0, eMultimedia = 1
            if (hr != 0 || device == null) return;

            Guid iidVol = typeof(IAudioEndpointVolume).GUID;
            object volObj;
            if (device.Activate(ref iidVol, 23, IntPtr.Zero, out volObj) == 0)
            {
                _vol = (IAudioEndpointVolume)volObj;
            }

            Guid iidMeter = typeof(IAudioMeterInformation).GUID;
            object meterObj;
            if (device.Activate(ref iidMeter, 23, IntPtr.Zero, out meterObj) == 0)
            {
                _meter = (IAudioMeterInformation)meterObj;
            }

            Guid iidMgr = typeof(IAudioSessionManager2).GUID;
            object mgrObj;
            if (device.Activate(ref iidMgr, 23, IntPtr.Zero, out mgrObj) == 0)
            {
                _sessMgr = (IAudioSessionManager2)mgrObj;
            }
            Marshal.ReleaseComObject(device);
            Marshal.ReleaseComObject(enumerator);
        }

        private static void ReleaseInterfaces()
        {
            try { if (_vol != null) Marshal.ReleaseComObject(_vol); } catch { }
            try { if (_meter != null) Marshal.ReleaseComObject(_meter); } catch { }
            try { if (_sessMgr != null) Marshal.ReleaseComObject(_sessMgr); } catch { }
            _vol = null;
            _meter = null;
            _sessMgr = null;
        }

        private static bool IsProcessMatch(uint pid, string appMatch)
        {
            if (pid == 0 || string.IsNullOrEmpty(appMatch)) return false;
            try
            {
                using (var p = Process.GetProcessById((int)pid))
                {
                    return p.ProcessName.IndexOf(appMatch, StringComparison.OrdinalIgnoreCase) >= 0;
                }
            }
            catch { return false; }
        }

        public sealed class AudioSessionEntry
        {
            public int Pid;
            public string ProcessName;
            public int State; // 0=Inactive, 1=Active, 2=Expired
            public float Peak;
            public bool Muted;
        }

        public static List<AudioSessionEntry> GetAudioSessions()
        {
            var list = new List<AudioSessionEntry>();
            lock (_lock)
            {
                try
                {
                    EnsureInterfaces();
                    if (_sessMgr == null) return list;
                    IAudioSessionEnumerator enumerator;
                    if (_sessMgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return list;
                    try
                    {
                        int count;
                        enumerator.GetCount(out count);
                        for (int i = 0; i < count; i++)
                        {
                            IAudioSessionControl2 ctrl;
                            if (enumerator.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                            try
                            {
                                if (ctrl.IsSystemSoundsSession() == 0) continue;
                                uint pid;
                                ctrl.GetProcessId(out pid);
                                if (pid == 0) continue;
                                int state = 0;
                                ctrl.GetState(out state);
                                float peak = 0f;
                                var meter = ctrl as IAudioMeterInformation;
                                if (meter != null) meter.GetPeakValue(out peak);
                                bool muted = false;
                                var sav = ctrl as ISimpleAudioVolume;
                                if (sav != null) sav.GetMute(out muted);
                                string procName = "";
                                try
                                {
                                    using (var p = Process.GetProcessById((int)pid)) procName = p.ProcessName ?? "";
                                }
                                catch { }
                                if (string.IsNullOrEmpty(procName)) continue;
                                list.Add(new AudioSessionEntry
                                {
                                    Pid = (int)pid,
                                    ProcessName = procName,
                                    State = state,
                                    Peak = peak,
                                    Muted = muted
                                });
                            }
                            finally { Marshal.ReleaseComObject(ctrl); }
                        }
                    }
                    finally { Marshal.ReleaseComObject(enumerator); }
                }
                catch { ReleaseInterfaces(); }
            }
            return list;
        }

        public static Dictionary<string, object> GetAppAudio(string appMatch)
        {
            var res = new Dictionary<string, object>();
            res["active"] = false;
            res["volume"] = 100;
            res["muted"] = false;
            res["peak"] = 0.0;
            lock (_lock)
            {
                try
                {
                    EnsureInterfaces();
                    if (_sessMgr == null) return res;
                    IAudioSessionEnumerator enumerator;
                    if (_sessMgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return res;
                    try
                    {
                        int count;
                        enumerator.GetCount(out count);
                        for (int i = 0; i < count; i++)
                        {
                            IAudioSessionControl2 ctrl;
                            if (enumerator.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                            try
                            {
                                uint pid;
                                ctrl.GetProcessId(out pid);
                                if (!IsProcessMatch(pid, appMatch)) continue;
                                var sav = ctrl as ISimpleAudioVolume;
                                if (sav != null)
                                {
                                    float lvl = 1.0f; bool m = false;
                                    sav.GetMasterVolume(out lvl);
                                    sav.GetMute(out m);
                                    res["active"] = true;
                                    res["volume"] = (int)Math.Round(lvl * 100.0f);
                                    res["muted"] = m;
                                    var meter = ctrl as IAudioMeterInformation;
                                    if (meter != null)
                                    {
                                        float pk = 0f;
                                        if (meter.GetPeakValue(out pk) == 0) res["peak"] = Math.Round(pk, 3);
                                    }
                                    break;
                                }
                            }
                            finally { Marshal.ReleaseComObject(ctrl); }
                        }
                    }
                    finally { Marshal.ReleaseComObject(enumerator); }
                }
                catch { ReleaseInterfaces(); }
            }
            return res;
        }

        public static Dictionary<string, object> SetAppVolume(string appMatch, int percent)
        {
            if (percent < 0) percent = 0;
            if (percent > 100) percent = 100;
            lock (_lock)
            {
                try
                {
                    EnsureInterfaces();
                    if (_sessMgr != null)
                    {
                        IAudioSessionEnumerator enumerator;
                        if (_sessMgr.GetSessionEnumerator(out enumerator) == 0 && enumerator != null)
                        {
                            try
                            {
                                int count; enumerator.GetCount(out count);
                                Guid ctx = Guid.Empty;
                                for (int i = 0; i < count; i++)
                                {
                                    IAudioSessionControl2 ctrl;
                                    if (enumerator.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                                    try
                                    {
                                        uint pid; ctrl.GetProcessId(out pid);
                                        if (!IsProcessMatch(pid, appMatch)) continue;
                                        var sav = ctrl as ISimpleAudioVolume;
                                        if (sav != null)
                                        {
                                            sav.SetMasterVolume(percent / 100.0f, ref ctx);
                                            if (percent > 0) sav.SetMute(false, ref ctx);
                                        }
                                    }
                                    finally { Marshal.ReleaseComObject(ctrl); }
                                }
                            }
                            finally { Marshal.ReleaseComObject(enumerator); }
                        }
                    }
                }
                catch { ReleaseInterfaces(); }
            }
            return GetAppAudio(appMatch);
        }

        public static Dictionary<string, object> SetAppMute(string appMatch, bool? mute)
        {
            lock (_lock)
            {
                try
                {
                    EnsureInterfaces();
                    if (_sessMgr != null)
                    {
                        IAudioSessionEnumerator enumerator;
                        if (_sessMgr.GetSessionEnumerator(out enumerator) == 0 && enumerator != null)
                        {
                            try
                            {
                                int count; enumerator.GetCount(out count);
                                Guid ctx = Guid.Empty;
                                bool? resolvedTarget = mute;
                                for (int i = 0; i < count; i++)
                                {
                                    IAudioSessionControl2 ctrl;
                                    if (enumerator.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                                    try
                                    {
                                        uint pid; ctrl.GetProcessId(out pid);
                                        if (!IsProcessMatch(pid, appMatch)) continue;
                                        var sav = ctrl as ISimpleAudioVolume;
                                        if (sav != null)
                                        {
                                            if (!resolvedTarget.HasValue)
                                            {
                                                bool cur; sav.GetMute(out cur);
                                                resolvedTarget = !cur;
                                            }
                                            sav.SetMute(resolvedTarget.Value, ref ctx);
                                        }
                                    }
                                    finally { Marshal.ReleaseComObject(ctrl); }
                                }
                            }
                            finally { Marshal.ReleaseComObject(enumerator); }
                        }
                    }
                }
                catch { ReleaseInterfaces(); }
            }
            return GetAppAudio(appMatch);
        }

        public static Dictionary<string, object> GetState()
        {
            var res = new Dictionary<string, object>();
            res["volume"] = 50;
            res["muted"] = false;
            res["peak"] = 0.0;
            lock (_lock)
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    try
                    {
                        EnsureInterfaces();
                        if (_vol == null) break;
                        float level = 0;
                        bool muted = false;
                        float peak = 0;
                        _vol.GetMasterVolumeLevelScalar(out level);
                        _vol.GetMute(out muted);
                        if (_meter != null) _meter.GetPeakValue(out peak);
                        res["volume"] = (int)Math.Round(level * 100.0f);
                        res["muted"] = muted;
                        res["peak"] = Math.Round(peak, 3);
                        break;
                    }
                    catch
                    {
                        ReleaseInterfaces();
                    }
                }
            }
            return res;
        }

        public static Dictionary<string, object> SetVolume(int percent)
        {
            if (percent < 0) percent = 0;
            if (percent > 100) percent = 100;
            lock (_lock)
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    try
                    {
                        EnsureInterfaces();
                        if (_vol == null) break;
                        _vol.SetMasterVolumeLevelScalar(percent / 100.0f, Guid.Empty);
                        if (percent > 0)
                        {
                            bool muted;
                            _vol.GetMute(out muted);
                            if (muted) _vol.SetMute(false, Guid.Empty);
                        }
                        break;
                    }
                    catch
                    {
                        ReleaseInterfaces();
                    }
                }
            }
            return GetState();
        }

        public static Dictionary<string, object> SetMute(bool? mute)
        {
            lock (_lock)
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    try
                    {
                        EnsureInterfaces();
                        if (_vol == null) break;
                        bool target;
                        if (mute.HasValue)
                        {
                            target = mute.Value;
                        }
                        else
                        {
                            bool current;
                            _vol.GetMute(out current);
                            target = !current;
                        }
                        _vol.SetMute(target, Guid.Empty);
                        break;
                    }
                    catch
                    {
                        ReleaseInterfaces();
                    }
                }
            }
            return GetState();
        }
    }

    // ==================== SMTC NOW PLAYING ====================
    internal static class MediaController
    {
        private static GlobalSystemMediaTransportControlsSessionManager _mgr;
        private static string _lastArtKey = "";
        private static string _cachedArtB64 = null;
        private static IntPtr _lastFallbackMediaHwnd = IntPtr.Zero;
        private static string _lastFallbackApp = "";

        private static readonly Dictionary<string, string> KnownLocalPlayers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "vlc", "VLC" },
            { "wmplayer", "Windows Media Player" },
            { "microsoft.media.player", "Media Player" },
            { "video.ui", "Movies & TV" },
            { "music.ui", "Groove Music" },
            { "mpc-hc", "MPC-HC" },
            { "mpc-hc64", "MPC-HC" },
            { "mpc-be", "MPC-BE" },
            { "mpc-be64", "MPC-BE" },
            { "potplayermini64", "PotPlayer" },
            { "potplayermini", "PotPlayer" },
            { "mpv", "mpv" },
            { "foobar2000", "foobar2000" },
            { "aimp", "AIMP" },
            { "winamp", "Winamp" },
            { "kmplayer", "KMPlayer" },
            { "gom", "GOM Player" },
            { "mediamonkey", "MediaMonkey" },
            { "itunes", "iTunes" },
            { "musicbee", "MusicBee" },
            { "audacious", "Audacious" }
        };

        private static readonly HashSet<string> IgnoredAudioProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Knit", "WinBridge", "node", "Discord", "DiscordCanary", "DiscordPTB",
            "Antigravity", "agy", "explorer", "svchost", "audiodg", "ShellExperienceHost",
            "SearchHost", "SystemSettings", "msedgewebview2", "Teams", "ms-teams", "Zoom"
        };

        private static string CleanLocalPlayerTitle(string rawTitle, string prettyApp)
        {
            if (string.IsNullOrEmpty(rawTitle)) return "";
            string t = rawTitle.Trim();
            string[] suffixes = new string[] {
                " - VLC media player", " — VLC media player",
                " - Windows Media Player Legacy", " - Windows Media Player",
                " - Media Player", " - Movies & TV", " - Groove Music",
                " - PotPlayer", " - MPC-HC", " - MPC-BE", " - mpv",
                " - foobar2000", " - AIMP", " - Winamp",
                " - Google Chrome", " - Brave", " - Microsoft Edge", " - Mozilla Firefox"
            };
            foreach (var sfx in suffixes)
            {
                if (t.EndsWith(sfx, StringComparison.OrdinalIgnoreCase))
                {
                    t = t.Substring(0, t.Length - sfx.Length).Trim();
                    break;
                }
            }
            // Bare idle player titles mean no file is currently loaded
            if (t.Equals("VLC media player", StringComparison.OrdinalIgnoreCase)
                || t.Equals("Windows Media Player", StringComparison.OrdinalIgnoreCase)
                || t.Equals("Windows Media Player Legacy", StringComparison.OrdinalIgnoreCase)
                || t.Equals("Media Player", StringComparison.OrdinalIgnoreCase)
                || t.Equals("Movies & TV", StringComparison.OrdinalIgnoreCase)
                || t.Equals(prettyApp, StringComparison.OrdinalIgnoreCase))
            {
                return "";
            }
            return t;
        }

        private static string FindWindowTitleForPid(int targetPid, out IntPtr foundHwnd)
        {
            IntPtr bestHwnd = IntPtr.Zero;
            string bestTitle = "";
            Native.EnumWindows((hWnd, lParam) =>
            {
                try
                {
                    uint p;
                    Native.GetWindowThreadProcessId(hWnd, out p);
                    if ((int)p != targetPid) return true;
                    if (!Native.IsWindowVisible(hWnd)) return true;
                    int len = Native.GetWindowTextLengthW(hWnd);
                    if (len <= 0 || len > 512) return true;
                    var sb = new StringBuilder(len + 2);
                    Native.GetWindowTextW(hWnd, sb, sb.Capacity);
                    string s = sb.ToString().Trim();
                    if (!string.IsNullOrEmpty(s))
                    {
                        bestHwnd = hWnd;
                        bestTitle = s;
                        return false;
                    }
                }
                catch { }
                return true;
            }, IntPtr.Zero);
            foundHwnd = bestHwnd;
            return bestTitle;
        }

        private static Dictionary<string, object> DetectLocalMediaFallback()
        {
            try
            {
                var sessions = CoreAudio.GetAudioSessions();
                // 1) Active known local media player (VLC, Windows Media Player, Media Player, MPC-HC, PotPlayer, mpv...)
                CoreAudio.AudioSessionEntry bestActiveKnown = null;
                CoreAudio.AudioSessionEntry bestActiveAny = null;
                foreach (var s in sessions)
                {
                    bool isKnown = KnownLocalPlayers.ContainsKey(s.ProcessName);
                    bool isPlayingNow = (s.Peak > 0.0004f) || (s.State == 1);
                    if (isKnown && isPlayingNow)
                    {
                        if (bestActiveKnown == null || s.Peak > bestActiveKnown.Peak) bestActiveKnown = s;
                    }
                    else if (!isKnown && !IgnoredAudioProcs.Contains(s.ProcessName) && s.State == 1 && s.Peak > 0.0012f)
                    {
                        if (bestActiveAny == null || s.Peak > bestActiveAny.Peak) bestActiveAny = s;
                    }
                }

                CoreAudio.AudioSessionEntry chosen = bestActiveKnown ?? bestActiveAny;
                if (chosen != null)
                {
                    string prettyApp;
                    if (!KnownLocalPlayers.TryGetValue(chosen.ProcessName, out prettyApp))
                        prettyApp = FormatAppName(chosen.ProcessName);
                    IntPtr hwnd;
                    string rawTitle = FindWindowTitleForPid(chosen.Pid, out hwnd);
                    string cleanTitle = CleanLocalPlayerTitle(rawTitle, prettyApp);
                    if (string.IsNullOrEmpty(cleanTitle)) cleanTitle = prettyApp + " Audio";
                    _lastFallbackMediaHwnd = hwnd;
                    _lastFallbackApp = prettyApp;
                    bool playing = chosen.Peak > 0.0004f || chosen.State == 1;
                    return new Dictionary<string, object> {
                        { "active", true },
                        { "title", cleanTitle },
                        { "artist", prettyApp },
                        { "album", "" },
                        { "app", prettyApp },
                        { "status", playing ? "Playing" : "Paused" },
                        { "artKey", "local|" + prettyApp + "|" + cleanTitle },
                        { "hasArt", false },
                        { "positionSec", 0.0 },
                        { "durationSec", 0.0 },
                        { "canSeek", false },
                        { "target", "all" },
                        { "isLocalFallback", true }
                    };
                }

                // 2) Paused known local media player that still has a file open (e.g. VLC / WMP paused mid-video!)
                foreach (var p in Process.GetProcesses())
                {
                    try
                    {
                        string prettyApp;
                        if (!KnownLocalPlayers.TryGetValue(p.ProcessName, out prettyApp)) continue;
                        IntPtr hwnd = p.MainWindowHandle;
                        string rawTitle = p.MainWindowTitle;
                        if (string.IsNullOrEmpty(rawTitle)) rawTitle = FindWindowTitleForPid(p.Id, out hwnd);
                        string cleanTitle = CleanLocalPlayerTitle(rawTitle, prettyApp);
                        if (!string.IsNullOrEmpty(cleanTitle))
                        {
                            _lastFallbackMediaHwnd = hwnd;
                            _lastFallbackApp = prettyApp;
                            return new Dictionary<string, object> {
                                { "active", true },
                                { "title", cleanTitle },
                                { "artist", prettyApp },
                                { "album", "" },
                                { "app", prettyApp },
                                { "status", "Paused" },
                                { "artKey", "local|" + prettyApp + "|" + cleanTitle },
                                { "hasArt", false },
                                { "positionSec", 0.0 },
                                { "durationSec", 0.0 },
                                { "canSeek", false },
                                { "target", "all" },
                                { "isLocalFallback", true }
                            };
                        }
                    }
                    catch { }
                    finally { try { p.Dispose(); } catch { } }
                }
            }
            catch { }
            return null;
        }

        private static T AwaitWinRT<T>(Windows.Foundation.IAsyncOperation<T> op, int timeoutMs)
        {
            if (op == null) return default(T);
            using (var done = new ManualResetEventSlim(false))
            {
                op.Completed = delegate(Windows.Foundation.IAsyncOperation<T> info, Windows.Foundation.AsyncStatus status)
                {
                    try { done.Set(); } catch { }
                };
                if (op.Status != Windows.Foundation.AsyncStatus.Started) done.Set();
                if (!done.Wait(timeoutMs)) return default(T);
                if (op.Status == Windows.Foundation.AsyncStatus.Completed) return op.GetResults();
                return default(T);
            }
        }

        private static GlobalSystemMediaTransportControlsSessionManager GetManager()
        {
            if (_mgr != null) return _mgr;
            try
            {
                _mgr = AwaitWinRT(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), 1500);
            }
            catch { _mgr = null; }
            return _mgr;
        }

        private static string FormatAppName(string appId)
        {
            if (string.IsNullOrEmpty(appId)) return "Media";
            string lower = appId.ToLowerInvariant();
            if (lower.Contains("spotify")) return "Spotify";
            if (lower.Contains("chrome")) return "Chrome";
            if (lower.Contains("msedge") || lower.Contains("edge")) return "Edge";
            if (lower.Contains("firefox")) return "Firefox";
            if (lower.Contains("brave")) return "Brave";
            if (lower.Contains("opera")) return "Opera";
            if (lower.Contains("vlc")) return "VLC";
            if (lower.Contains("applemusic")) return "Apple Music";
            if (lower.Contains("youtube")) return "YouTube";
            if (lower.Contains("zune") || lower.Contains("mediaplayer")) return "Media Player";
            int bang = appId.IndexOf('!');
            if (bang > 0) appId = appId.Substring(0, bang);
            int dot = appId.LastIndexOf('.');
            if (dot >= 0 && dot + 1 < appId.Length) appId = appId.Substring(dot + 1);
            if (appId.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) appId = appId.Substring(0, appId.Length - 4);
            return appId;
        }

        private static GlobalSystemMediaTransportControlsSession FindTargetSession(GlobalSystemMediaTransportControlsSessionManager mgr, string targetApp)
        {
            if (mgr == null) return null;
            if (!string.IsNullOrEmpty(targetApp) && !targetApp.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    var sessions = mgr.GetSessions();
                    if (sessions != null)
                    {
                        for (int i = 0; i < sessions.Count; i++)
                        {
                            var s = sessions[i];
                            string aid = s.SourceAppUserModelId ?? "";
                            if (aid.IndexOf(targetApp, StringComparison.OrdinalIgnoreCase) >= 0) return s;
                        }
                    }
                }
                catch { }
                return null;
            }
            var cur = mgr.GetCurrentSession();
            if (cur == null)
            {
                var sessions = mgr.GetSessions();
                if (sessions != null && sessions.Count > 0) cur = sessions[0];
            }
            return cur;
        }

        public static Dictionary<string, object> GetNowPlaying(bool includeArt, string targetApp)
        {
            var res = new Dictionary<string, object>();
            res["active"] = false;
            res["title"] = "";
            res["artist"] = "";
            res["album"] = "";
            res["app"] = "";
            res["status"] = "Stopped";
            res["artKey"] = "";
            res["target"] = string.IsNullOrEmpty(targetApp) ? "all" : targetApp;
            try
            {
                var mgr = GetManager();
                var session = mgr != null ? FindTargetSession(mgr, targetApp) : null;
                if (session != null)
                {
                    var pb = session.GetPlaybackInfo();
                    string statusStr = pb != null ? pb.PlaybackStatus.ToString() : "Stopped";
                    string appName = FormatAppName(session.SourceAppUserModelId);

                    var props = AwaitWinRT(session.TryGetMediaPropertiesAsync(), 1000);
                    if (props != null)
                    {
                        string title = props.Title ?? "";
                        string artist = props.Artist ?? "";
                        string album = props.AlbumTitle ?? "";
                        string artKey = appName + "|" + title + "|" + artist;

                        res["active"] = !string.IsNullOrEmpty(title) || statusStr == "Playing" || statusStr == "Paused";
                        res["title"] = title;
                        res["artist"] = artist;
                        res["album"] = album;
                        res["app"] = appName;
                        res["status"] = statusStr;
                        res["artKey"] = artKey;

                        try
                        {
                            var tl = session.GetTimelineProperties();
                            if (tl != null)
                            {
                                double startSec = tl.StartTime.TotalSeconds;
                                double endSec = tl.EndTime.TotalSeconds;
                                double posSec = tl.Position.TotalSeconds;
                                if (statusStr == "Playing" && tl.LastUpdatedTime != DateTimeOffset.MinValue)
                                {
                                    double elapsed = (DateTimeOffset.UtcNow - tl.LastUpdatedTime.ToUniversalTime()).TotalSeconds;
                                    if (elapsed > 0 && elapsed < 7200) posSec += elapsed;
                                }
                                double durSec = Math.Max(0, endSec - startSec);
                                double relPos = Math.Max(0, Math.Min(durSec, posSec - startSec));
                                res["positionSec"] = Math.Round(relPos, 2);
                                res["durationSec"] = Math.Round(durSec, 2);
                                res["canSeek"] = durSec > 1.0;
                            }
                            else
                            {
                                res["positionSec"] = 0.0;
                                res["durationSec"] = 0.0;
                                res["canSeek"] = false;
                            }
                        }
                        catch
                        {
                            res["positionSec"] = 0.0;
                            res["durationSec"] = 0.0;
                            res["canSeek"] = false;
                        }

                        if (artKey != _lastArtKey)
                        {
                            _lastArtKey = artKey;
                            _cachedArtB64 = null;
                            if (props.Thumbnail != null)
                            {
                                try
                                {
                                    using (var ras = AwaitWinRT(props.Thumbnail.OpenReadAsync(), 1000))
                                    {
                                        if (ras != null && ras.Size > 0 && ras.Size < 4 * 1024 * 1024)
                                        {
                                            uint sz = (uint)ras.Size;
                                            using (var reader = new DataReader(ras.GetInputStreamAt(0)))
                                            {
                                                AwaitWinRT<uint>(reader.LoadAsync(sz), 1000);
                                                byte[] bytes = new byte[sz];
                                                reader.ReadBytes(bytes);
                                                using (var rawMs = new MemoryStream(bytes))
                                                using (var bmp = Image.FromStream(rawMs))
                                                using (var thumb = new Bitmap(160, 160))
                                                using (var g = Graphics.FromImage(thumb))
                                                using (var ms = new MemoryStream())
                                                {
                                                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                                    g.DrawImage(bmp, 0, 0, 160, 160);
                                                    SaveJpeg(thumb, ms, 75L);
                                                    _cachedArtB64 = "data:image/jpeg;base64," + Convert.ToBase64String(ms.ToArray());
                                                }
                                            }
                                        }
                                    }
                                }
                                catch { _cachedArtB64 = null; }
                            }
                        }
                        if (includeArt && _cachedArtB64 != null)
                        {
                            res["art"] = _cachedArtB64;
                        }
                        res["hasArt"] = (_cachedArtB64 != null);
                    }
                }
            }
            catch
            {
                _mgr = null;
            }

            // Universal Local Player Fallback (VLC, Windows Media Player, Media Player, MPC-HC, PotPlayer, mpv, any active audio app!)
            bool isAllScope = string.IsNullOrEmpty(targetApp) || targetApp.Equals("all", StringComparison.OrdinalIgnoreCase);
            if (isAllScope)
            {
                string smtcStatus = res.ContainsKey("status") ? Convert.ToString(res["status"]) : "Stopped";
                bool smtcActive = res.ContainsKey("active") && (bool)res["active"];
                bool smtcPlaying = smtcActive && smtcStatus == "Playing";
                if (!smtcPlaying)
                {
                    var local = DetectLocalMediaFallback();
                    if (local != null)
                    {
                        string localStatus = Convert.ToString(local["status"]);
                        // Prefer actively playing VLC/WMP over a paused Spotify/Chrome session, or show paused VLC/WMP if SMTC is completely idle!
                        if (localStatus == "Playing" || !smtcActive)
                        {
                            return local;
                        }
                    }
                }
                else
                {
                    _lastFallbackMediaHwnd = IntPtr.Zero;
                    _lastFallbackApp = "";
                }
            }
            return res;
        }

        public static bool Control(string action, string targetApp)
        {
            bool appSpecific = !string.IsNullOrEmpty(targetApp) && !targetApp.Equals("all", StringComparison.OrdinalIgnoreCase);
            bool smtcPlaying = false;
            GlobalSystemMediaTransportControlsSession session = null;
            try
            {
                var mgr = GetManager();
                session = FindTargetSession(mgr, targetApp);
                if (session != null)
                {
                    var pb = session.GetPlaybackInfo();
                    smtcPlaying = pb != null && pb.PlaybackStatus.ToString() == "Playing";
                }
            }
            catch { }

            // If a local media player (VLC, Windows Media Player, MPC-HC, etc.) is active while SMTC is NOT playing,
            // send WM_APPCOMMAND directly to that player window (works even when VLC/WMP is minimized or unfocused!)
            if (!appSpecific && !smtcPlaying && _lastFallbackMediaHwnd != IntPtr.Zero && Native.IsWindowVisible(_lastFallbackMediaHwnd))
            {
                int appCmd = 0;
                if (action == "play_pause") appCmd = 14;      // APPCOMMAND_MEDIA_PLAY_PAUSE
                else if (action == "next") appCmd = 11;       // APPCOMMAND_MEDIA_NEXTTRACK
                else if (action == "prev") appCmd = 12;       // APPCOMMAND_MEDIA_PREVIOUSTRACK
                else if (action == "stop") appCmd = 13;       // APPCOMMAND_MEDIA_STOP
                if (appCmd != 0)
                {
                    try
                    {
                        Native.SendMessage(_lastFallbackMediaHwnd, 0x0319, _lastFallbackMediaHwnd, new IntPtr(appCmd << 16));
                        return true;
                    }
                    catch { }
                }
            }

            try
            {
                if (session != null)
                {
                    if (action == "play_pause" && AwaitWinRT(session.TryTogglePlayPauseAsync(), 600)) return true;
                    if (action == "next" && AwaitWinRT(session.TrySkipNextAsync(), 600)) return true;
                    if (action == "prev" && AwaitWinRT(session.TrySkipPreviousAsync(), 600)) return true;
                    if (action == "stop" && AwaitWinRT(session.TryStopAsync(), 600)) return true;
                }
            }
            catch { }

            // If targeting Spotify ONLY, NEVER send global media keys (would pause YouTube/Brave!)
            if (appSpecific) return false;

            // Fallback to Windows virtual media keys in Full PC mode
            if (action == "play_pause") { InputController.TapVk(0xB3); return true; }
            if (action == "next") { InputController.TapVk(0xB0); return true; }
            if (action == "prev") { InputController.TapVk(0xB1); return true; }
            if (action == "stop") { InputController.TapVk(0xB2); return true; }
            return false;
        }

        public static bool Seek(double sec, string targetApp)
        {
            try
            {
                var mgr = GetManager();
                if (mgr == null) return false;
                var session = FindTargetSession(mgr, targetApp);
                if (session == null) return false;
                var tl = session.GetTimelineProperties();
                double startSec = tl != null ? tl.StartTime.TotalSeconds : 0.0;
                double endSec = tl != null ? tl.EndTime.TotalSeconds : 0.0;
                double absSec = startSec + Math.Max(0.0, sec);
                if (endSec > startSec) absSec = Math.Min(endSec, absSec);
                long ticks = (long)(absSec * 10000000.0);
                return AwaitWinRT(session.TryChangePlaybackPositionAsync(ticks), 900);
            }
            catch { return false; }
        }

        public static ImageCodecInfo JpegCodec = GetJpegCodec();
        private static ImageCodecInfo GetJpegCodec()
        {
            foreach (var c in ImageCodecInfo.GetImageEncoders())
            {
                if (c.FormatID == ImageFormat.Jpeg.Guid) return c;
            }
            return null;
        }

        public static void SaveJpeg(Image img, Stream s, long quality)
        {
            if (JpegCodec == null) { img.Save(s, ImageFormat.Jpeg); return; }
            using (var ep = new EncoderParameters(1))
            {
                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
                img.Save(s, JpegCodec, ep);
            }
        }
    }

    // ==================== INPUT INJECTION ====================
    internal static class InputController
    {
        private static readonly Dictionary<string, ushort> KeyMap = BuildKeyMap();
        private static readonly HashSet<ushort> ExtendedKeys = new HashSet<ushort>(new ushort[] {
            0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, // PgUp, PgDn, End, Home, Arrows
            0x2D, 0x2E, 0x5B, 0x5C, 0x5D, 0xA1, 0xA3, 0xA5, 0x6F  // Ins, Del, LWin, RWin, Apps, RShift, RCtrl, RAlt, Divide
        });

        private static Dictionary<string, ushort> BuildKeyMap()
        {
            var m = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
            m["ctrl"] = 0xA2; m["control"] = 0xA2; m["lctrl"] = 0xA2; m["leftctrl"] = 0xA2; m["controlleft"] = 0xA2;
            m["rctrl"] = 0xA3; m["rightctrl"] = 0xA3; m["controlright"] = 0xA3;
            m["shift"] = 0xA0; m["lshift"] = 0xA0; m["leftshift"] = 0xA0; m["shiftleft"] = 0xA0;
            m["rshift"] = 0xA1; m["rightshift"] = 0xA1; m["shiftright"] = 0xA1;
            m["alt"] = 0xA4; m["lalt"] = 0xA4; m["leftalt"] = 0xA4; m["altleft"] = 0xA4;
            m["ralt"] = 0xA5; m["rightalt"] = 0xA5; m["altright"] = 0xA5; m["altgr"] = 0xA5;
            m["win"] = 0x5B; m["meta"] = 0x5B; m["lwin"] = 0x5B; m["rwin"] = 0x5C;
            m["enter"] = 0x0D; m["return"] = 0x0D;
            m["esc"] = 0x1B; m["escape"] = 0x1B;
            m["tab"] = 0x09;
            m["space"] = 0x20;
            m["backspace"] = 0x08; m["bksp"] = 0x08;
            m["delete"] = 0x2E; m["del"] = 0x2E;
            m["insert"] = 0x2D; m["ins"] = 0x2D;
            m["home"] = 0x24; m["end"] = 0x23;
            m["pageup"] = 0x21; m["pgup"] = 0x21;
            m["pagedown"] = 0x22; m["pgdn"] = 0x22;
            m["left"] = 0x25; m["arrowleft"] = 0x25;
            m["up"] = 0x26; m["arrowup"] = 0x26;
            m["right"] = 0x27; m["arrowright"] = 0x27;
            m["down"] = 0x28; m["arrowdown"] = 0x28;
            m["printscreen"] = 0x2C; m["prtsc"] = 0x2C;
            m["capslock"] = 0x14; m["numlock"] = 0x90;
            m["mediaplaypause"] = 0xB3; m["medianext"] = 0xB0; m["mediaprev"] = 0xB1; m["mediastop"] = 0xB2;
            m["volumemute"] = 0xAD; m["volumedown"] = 0xAE; m["volumeup"] = 0xAF;
            m["minus"] = 0xBD; m["-"] = 0xBD; m["equal"] = 0xBB; m["="] = 0xBB;
            m["["] = 0xDB; m["]"] = 0xDD; m["\\"] = 0xDC; m[";"] = 0xBA; m["'"] = 0xDE;
            m[","] = 0xBC; m["."] = 0xBE; m["/"] = 0xBF; m["`"] = 0xC0;
            for (int i = 0; i <= 9; i++) m["num" + i] = (ushort)(0x60 + i);
            m["num*"] = 0x6A; m["num+"] = 0x6B; m["num-"] = 0x6D; m["num."] = 0x6E; m["num/"] = 0x6F;
            for (int i = 1; i <= 24; i++) m["f" + i] = (ushort)(0x6F + i);
            for (char c = 'a'; c <= 'z'; c++) m[c.ToString()] = (ushort)char.ToUpperInvariant(c);
            for (char c = '0'; c <= '9'; c++) m[c.ToString()] = (ushort)c;
            for (int i = 0; i <= 9; i++) m["num" + i] = (ushort)(0x60 + i);
            return m;
        }

        private static Screen GetMonitor(int monitorIndex)
        {
            var screens = Screen.AllScreens;
            if (screens.Length == 0) return Screen.PrimaryScreen;
            if (monitorIndex < 0 || monitorIndex >= screens.Length) return Screen.PrimaryScreen;
            return screens[monitorIndex];
        }

        private static void NormToVirtualAbs(int monitorIndex, double nx, double ny, out int absX, out int absY)
        {
            Screen s = GetMonitor(monitorIndex);
            if (nx < 0) nx = 0; if (nx > 1) nx = 1;
            if (ny < 0) ny = 0; if (ny > 1) ny = 1;
            int px = s.Bounds.X + (int)Math.Round(nx * (s.Bounds.Width - 1));
            int py = s.Bounds.Y + (int)Math.Round(ny * (s.Bounds.Height - 1));

            int vx = Native.GetSystemMetrics(Native.SM_XVIRTUALSCREEN);
            int vy = Native.GetSystemMetrics(Native.SM_YVIRTUALSCREEN);
            int vw = Native.GetSystemMetrics(Native.SM_CXVIRTUALSCREEN);
            int vh = Native.GetSystemMetrics(Native.SM_CYVIRTUALSCREEN);
            if (vw <= 1) vw = s.Bounds.Width;
            if (vh <= 1) vh = s.Bounds.Height;

            absX = (int)Math.Round(((double)(px - vx) * 65535.0) / (vw - 1));
            absY = (int)Math.Round(((double)(py - vy) * 65535.0) / (vh - 1));
        }

        public static void MoveAbs(int monitorIndex, double nx, double ny)
        {
            int ax, ay;
            NormToVirtualAbs(monitorIndex, nx, ny, out ax, out ay);
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].U.mi.dx = ax;
            inp[0].U.mi.dy = ay;
            inp[0].U.mi.dwFlags = Native.MOUSEEVENTF_MOVE | Native.MOUSEEVENTF_ABSOLUTE | Native.MOUSEEVENTF_VIRTUALDESK;
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }

        public static void ClickScreenPoint(int px, int py)
        {
            int vx = Native.GetSystemMetrics(Native.SM_XVIRTUALSCREEN);
            int vy = Native.GetSystemMetrics(Native.SM_YVIRTUALSCREEN);
            int vw = Native.GetSystemMetrics(Native.SM_CXVIRTUALSCREEN);
            int vh = Native.GetSystemMetrics(Native.SM_CYVIRTUALSCREEN);
            if (vw <= 1) vw = Screen.PrimaryScreen.Bounds.Width;
            if (vh <= 1) vh = Screen.PrimaryScreen.Bounds.Height;
            int ax = (int)Math.Round(((double)(px - vx) * 65535.0) / Math.Max(1, vw - 1));
            int ay = (int)Math.Round(((double)(py - vy) * 65535.0) / Math.Max(1, vh - 1));
            if (ax < 0) ax = 0; if (ax > 65535) ax = 65535;
            if (ay < 0) ay = 0; if (ay > 65535) ay = 65535;
            var inp = new Native.INPUT[3];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].U.mi.dx = ax;
            inp[0].U.mi.dy = ay;
            inp[0].U.mi.dwFlags = Native.MOUSEEVENTF_MOVE | Native.MOUSEEVENTF_ABSOLUTE | Native.MOUSEEVENTF_VIRTUALDESK;
            inp[1].type = Native.INPUT_MOUSE;
            inp[1].U.mi.dwFlags = Native.MOUSEEVENTF_LEFTDOWN;
            inp[2].type = Native.INPUT_MOUSE;
            inp[2].U.mi.dwFlags = Native.MOUSEEVENTF_LEFTUP;
            Native.SendInput(3, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }

        public static void MoveRel(int dx, int dy)
        {
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].U.mi.dx = dx;
            inp[0].U.mi.dy = dy;
            inp[0].U.mi.dwFlags = Native.MOUSEEVENTF_MOVE;
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }

        private static void MouseBtnFlags(string btn, out uint downFlag, out uint upFlag)
        {
            if (btn == "right") { downFlag = Native.MOUSEEVENTF_RIGHTDOWN; upFlag = Native.MOUSEEVENTF_RIGHTUP; }
            else if (btn == "middle") { downFlag = Native.MOUSEEVENTF_MIDDLEDOWN; upFlag = Native.MOUSEEVENTF_MIDDLEUP; }
            else { downFlag = Native.MOUSEEVENTF_LEFTDOWN; upFlag = Native.MOUSEEVENTF_LEFTUP; }
        }

        public static void MouseButton(string btn, string action, int monitorIndex, double? nx, double? ny)
        {
            if (nx.HasValue && ny.HasValue) MoveAbs(monitorIndex, nx.Value, ny.Value);
            uint downF, upF;
            MouseBtnFlags(btn, out downF, out upF);

            if (action == "down")
            {
                var inp = new Native.INPUT[1];
                inp[0].type = Native.INPUT_MOUSE;
                inp[0].U.mi.dwFlags = downF;
                Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
            }
            else if (action == "up")
            {
                var inp = new Native.INPUT[1];
                inp[0].type = Native.INPUT_MOUSE;
                inp[0].U.mi.dwFlags = upF;
                Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
            }
            else if (action == "dblclick")
            {
                var inp = new Native.INPUT[4];
                for (int i = 0; i < 4; i++) inp[i].type = Native.INPUT_MOUSE;
                inp[0].U.mi.dwFlags = downF; inp[1].U.mi.dwFlags = upF;
                inp[2].U.mi.dwFlags = downF; inp[3].U.mi.dwFlags = upF;
                Native.SendInput(4, inp, Marshal.SizeOf(typeof(Native.INPUT)));
            }
            else
            {
                var inp = new Native.INPUT[2];
                inp[0].type = Native.INPUT_MOUSE; inp[0].U.mi.dwFlags = downF;
                inp[1].type = Native.INPUT_MOUSE; inp[1].U.mi.dwFlags = upF;
                Native.SendInput(2, inp, Marshal.SizeOf(typeof(Native.INPUT)));
            }
        }

        public static void Scroll(int dx, int dy)
        {
            var list = new List<Native.INPUT>();
            if (dy != 0)
            {
                var i = new Native.INPUT();
                i.type = Native.INPUT_MOUSE;
                i.U.mi.dwFlags = Native.MOUSEEVENTF_WHEEL;
                i.U.mi.mouseData = unchecked((uint)dy);
                list.Add(i);
            }
            if (dx != 0)
            {
                var i = new Native.INPUT();
                i.type = Native.INPUT_MOUSE;
                i.U.mi.dwFlags = Native.MOUSEEVENTF_HWHEEL;
                i.U.mi.mouseData = unchecked((uint)dx);
                list.Add(i);
            }
            if (list.Count > 0) Native.SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(Native.INPUT)));
        }

        private static ushort GetScanCode(ushort vk)
        {
            if (vk == 0xA4 || vk == 0xA5 || vk == 0x12) return 0x38; // LAlt / RAlt
            if (vk == 0xA2 || vk == 0xA3 || vk == 0x11) return 0x1D; // LCtrl / RCtrl
            if (vk == 0xA0 || vk == 0x10) return 0x2A;               // LShift
            if (vk == 0xA1) return 0x36;                             // RShift
            return (ushort)Native.MapVirtualKey(vk, 0);
        }

        public static void TapVk(ushort vk)
        {
            ushort scan = GetScanCode(vk);
            uint ext = ExtendedKeys.Contains(vk) ? Native.KEYEVENTF_EXTENDEDKEY : 0;
            var inp = new Native.INPUT[2];
            inp[0].type = Native.INPUT_KEYBOARD; inp[0].U.ki.wVk = vk; inp[0].U.ki.wScan = scan; inp[0].U.ki.dwFlags = ext;
            inp[1].type = Native.INPUT_KEYBOARD; inp[1].U.ki.wVk = vk; inp[1].U.ki.wScan = scan; inp[1].U.ki.dwFlags = ext | Native.KEYEVENTF_KEYUP;
            Native.SendInput(2, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }

        public static List<ushort> ParseComboVks(string combo)
        {
            var vks = new List<ushort>();
            if (string.IsNullOrEmpty(combo)) return vks;
            string[] parts = combo.Split(new char[] { '+' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (string raw in parts)
            {
                string p = raw.Trim();
                ushort vk;
                if (KeyMap.TryGetValue(p, out vk))
                {
                    vks.Add(vk);
                }
                else if (p.Length == 1)
                {
                    vks.Add((ushort)char.ToUpperInvariant(p[0]));
                }
            }
            return vks;
        }

        public static bool SendKeyCombo(string combo)
        {
            var vks = ParseComboVks(combo);
            if (vks.Count == 0) return false;

            // Press keys down sequentially with real hardware scan codes so Discord global keybinds (RAlt, RCtrl, combos) catch them reliably
            for (int i = 0; i < vks.Count; i++)
            {
                ushort vk = vks[i];
                ushort scan = GetScanCode(vk);
                uint ext = ExtendedKeys.Contains(vk) ? Native.KEYEVENTF_EXTENDEDKEY : 0;
                var inp = new Native.INPUT[1];
                inp[0].type = Native.INPUT_KEYBOARD;
                inp[0].U.ki.wVk = vk;
                inp[0].U.ki.wScan = scan;
                inp[0].U.ki.dwFlags = ext;
                Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
                if (vks.Count > 1 && i < vks.Count - 1) Thread.Sleep(18);
            }
            Thread.Sleep(70);
            // Release in reverse order
            for (int i = vks.Count - 1; i >= 0; i--)
            {
                ushort vk = vks[i];
                ushort scan = GetScanCode(vk);
                uint ext = ExtendedKeys.Contains(vk) ? Native.KEYEVENTF_EXTENDEDKEY : 0;
                var inp = new Native.INPUT[1];
                inp[0].type = Native.INPUT_KEYBOARD;
                inp[0].U.ki.wVk = vk;
                inp[0].U.ki.wScan = scan;
                inp[0].U.ki.dwFlags = ext | Native.KEYEVENTF_KEYUP;
                Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
                if (vks.Count > 1 && i > 0) Thread.Sleep(18);
            }
            return true;
        }

        public static void TypeUnicode(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            var list = new List<Native.INPUT>(text.Length * 2);
            foreach (char ch in text)
            {
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    // NEVER press raw Enter (0x0D) inside a typed text string — that submits chat/AI messages!
                    // Use Shift+Enter for safe in-box newlines whenever typing directly.
                    ushort shiftScan = GetScanCode(0xA0);
                    ushort enterScan = GetScanCode(0x0D);
                    var sd = new Native.INPUT(); sd.type = Native.INPUT_KEYBOARD; sd.U.ki.wVk = 0xA0; sd.U.ki.wScan = shiftScan;
                    var ed = new Native.INPUT(); ed.type = Native.INPUT_KEYBOARD; ed.U.ki.wVk = 0x0D; ed.U.ki.wScan = enterScan;
                    var eu = new Native.INPUT(); eu.type = Native.INPUT_KEYBOARD; eu.U.ki.wVk = 0x0D; eu.U.ki.wScan = enterScan; eu.U.ki.dwFlags = Native.KEYEVENTF_KEYUP;
                    var su = new Native.INPUT(); su.type = Native.INPUT_KEYBOARD; su.U.ki.wVk = 0xA0; su.U.ki.wScan = shiftScan; su.U.ki.dwFlags = Native.KEYEVENTF_KEYUP;
                    list.Add(sd); list.Add(ed); list.Add(eu); list.Add(su);
                    continue;
                }
                var d = new Native.INPUT();
                d.type = Native.INPUT_KEYBOARD;
                d.U.ki.wScan = (ushort)ch;
                d.U.ki.dwFlags = Native.KEYEVENTF_UNICODE;

                var u = new Native.INPUT();
                u.type = Native.INPUT_KEYBOARD;
                u.U.ki.wScan = (ushort)ch;
                u.U.ki.dwFlags = Native.KEYEVENTF_UNICODE | Native.KEYEVENTF_KEYUP;

                list.Add(d);
                list.Add(u);
            }
            if (list.Count > 0) Native.SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(Native.INPUT)));
        }
    }

    // ==================== HARDWARE SENSORS (DEDICATED GPU NVML + CPU TEMP) ====================
    internal static class HardwareSensorReader
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct NvmlUtilization { public uint gpu; public uint memory; }

        [StructLayout(LayoutKind.Sequential)]
        private struct NvmlMemory { public ulong total; public ulong free; public ulong used; }

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlInit_v2();

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlShutdown();

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlDeviceGetHandleByIndex_v2(uint index, out IntPtr device);

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlDeviceGetName(IntPtr device, StringBuilder name, uint length);

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlDeviceGetUtilizationRates(IntPtr device, out NvmlUtilization utilization);

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlDeviceGetMemoryInfo(IntPtr device, out NvmlMemory memory);

        [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int nvmlDeviceGetTemperature(IntPtr device, uint sensorType, out uint temp);

        private static readonly object _lock = new object();
        private static bool _nvmlTried = false;
        private static bool _nvmlReady = false;
        private static IntPtr _nvmlDev = IntPtr.Zero;
        private static string _gpuFullName = "";
        private static string _gpuShortName = "";

        private static string _cpuName = null;
        private static PerformanceCounter[] _tzCounters = null;
        private static bool _tzTried = false;
        private static string _wmiSensorNs = null;
        private static DateTime _lastWmiProbeUtc = DateTime.MinValue;

        public static void Shutdown()
        {
            lock (_lock)
            {
                if (_nvmlReady)
                {
                    try { nvmlShutdown(); } catch { }
                    _nvmlReady = false;
                    _nvmlDev = IntPtr.Zero;
                }
            }
        }

        private static void EnsureNvml()
        {
            if (_nvmlTried) return;
            _nvmlTried = true;
            try
            {
                if (nvmlInit_v2() == 0)
                {
                    IntPtr dev;
                    if (nvmlDeviceGetHandleByIndex_v2(0, out dev) == 0 && dev != IntPtr.Zero)
                    {
                        _nvmlDev = dev;
                        _nvmlReady = true;
                        var sb = new StringBuilder(128);
                        if (nvmlDeviceGetName(dev, sb, 128) == 0)
                        {
                            _gpuFullName = sb.ToString().Trim();
                            _gpuShortName = _gpuFullName
                                .Replace("NVIDIA GeForce ", "")
                                .Replace("NVIDIA ", "")
                                .Trim();
                        }
                    }
                    else
                    {
                        try { nvmlShutdown(); } catch { }
                    }
                }
            }
            catch { _nvmlReady = false; }
        }

        public static string GetCpuShortName()
        {
            if (_cpuName != null) return _cpuName;
            _cpuName = "CPU";
            try
            {
                using (var k = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0"))
                {
                    string raw = Convert.ToString(k != null ? k.GetValue("ProcessorNameString") : "") ?? "";
                    if (!string.IsNullOrEmpty(raw))
                    {
                        raw = raw.Replace("(R)", "").Replace("(TM)", "").Replace("CPU", "").Trim();
                        while (raw.Contains("  ")) raw = raw.Replace("  ", " ");
                        int idx = raw.IndexOf("Core ", StringComparison.OrdinalIgnoreCase);
                        if (idx >= 0) raw = raw.Substring(idx);
                        _cpuName = raw.Trim();
                    }
                }
            }
            catch { }
            return _cpuName;
        }

        private static bool TryReadWmiSensorNamespace(string ns, out double tempC)
        {
            tempC = 0;
            try
            {
                var scope = new ManagementScope(@"\\.\" + ns);
                scope.Connect();
                using (var searcher = new ManagementObjectSearcher(scope, new ObjectQuery("SELECT Name, Value FROM Sensor WHERE SensorType='Temperature'")))
                using (var results = searcher.Get())
                {
                    double? pkg = null, avg = null, anyCpu = null;
                    foreach (ManagementObject obj in results)
                    {
                        using (obj)
                        {
                            try
                            {
                                string n = Convert.ToString(obj["Name"] ?? "");
                                double v = Convert.ToDouble(obj["Value"]);
                                if (v < 10 || v > 125) continue;
                                if (n.IndexOf("CPU Package", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    n.IndexOf("Package", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    pkg = v; break;
                                }
                                if (n.IndexOf("Core Average", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    n.IndexOf("Tctl", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                    n.IndexOf("Tdie", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    avg = v;
                                }
                                else if (n.IndexOf("CPU", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                         n.IndexOf("Core #", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    if (!anyCpu.HasValue || v > anyCpu.Value) anyCpu = v;
                                }
                            }
                            catch { }
                        }
                    }
                    double? chosen = pkg ?? avg ?? anyCpu;
                    if (chosen.HasValue) { tempC = chosen.Value; return true; }
                }
            }
            catch { }
            return false;
        }

        private static bool TryReadCoreTempSharedMem(out double tempC)
        {
            tempC = 0;
            IntPtr hMap = Native.OpenFileMappingW(0x0004, false, "CoreTempMappingObject");
            if (hMap == IntPtr.Zero) return false;
            IntPtr ptr = IntPtr.Zero;
            try
            {
                ptr = Native.MapViewOfFile(hMap, 0x0004, 0, 0, UIntPtr.Zero);
                if (ptr == IntPtr.Zero) return false;
                // Official CoreTempSharedData struct layout:
                // uint[256] uiLoad (1024B), uint[256] uiTjMax (1024B), uint uiCoreCnt, uint uiCPUCnt, float[256] fTemp
                uint coreCnt = (uint)Marshal.ReadInt32(ptr, 2048);
                if (coreCnt == 0 || coreCnt > 128) return false;
                double maxT = 0;
                int tempOff = 2056;
                for (int i = 0; i < coreCnt; i++)
                {
                    int rawInt = Marshal.ReadInt32(ptr, tempOff + i * 4);
                    float f = BitConverter.ToSingle(BitConverter.GetBytes(rawInt), 0);
                    if (f > 10 && f < 125 && f > maxT) maxT = f;
                }
                if (maxT > 10) { tempC = maxT; return true; }
            }
            catch { }
            finally
            {
                if (ptr != IntPtr.Zero) Native.UnmapViewOfFile(ptr);
                Native.CloseHandle(hMap);
            }
            return false;
        }

        private static bool TryReadHwInfoSharedMem(out double tempC)
        {
            tempC = 0;
            IntPtr hMap = Native.OpenFileMappingW(0x0004, false, @"Global\HWiNFO_SENS_SM2");
            if (hMap == IntPtr.Zero) return false;
            IntPtr ptr = IntPtr.Zero;
            try
            {
                ptr = Native.MapViewOfFile(hMap, 0x0004, 0, 0, UIntPtr.Zero);
                if (ptr == IntPtr.Zero) return false;
                uint sig = (uint)Marshal.ReadInt32(ptr, 0);
                if (sig != 0x53695748 && sig != 0x48576953) return false; // "HWiS"
                uint readOff = (uint)Marshal.ReadInt32(ptr, 28);
                uint readSize = (uint)Marshal.ReadInt32(ptr, 32);
                uint readCnt = (uint)Marshal.ReadInt32(ptr, 36);
                if (readSize < 296 || readCnt == 0 || readCnt > 4096) return false;
                byte[] labelBuf = new byte[128];
                double? pkg = null, core = null;
                for (uint i = 0; i < readCnt; i++)
                {
                    int baseOff = (int)(readOff + i * readSize);
                    int rType = Marshal.ReadInt32(ptr, baseOff);
                    if (rType != 1) continue; // SENSOR_TYPE_TEMP = 1
                    Marshal.Copy(new IntPtr(ptr.ToInt64() + baseOff + 12), labelBuf, 0, 128);
                    string lbl = Encoding.ASCII.GetString(labelBuf).Split('\0')[0];
                    // Value (double) sits after: type(4) + sensorIdx(4) + id(4) + labelOrig(128) + labelUser(128) + unit(16) = 284
                    long vBits = Marshal.ReadInt64(ptr, baseOff + 284);
                    double val = BitConverter.Int64BitsToDouble(vBits);
                    if (val < 10 || val > 125) continue;
                    if (lbl.IndexOf("CPU Package", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        lbl.IndexOf("Core Max", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        lbl.IndexOf("Tctl/Tdie", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        pkg = val; break;
                    }
                    if (lbl.IndexOf("CPU", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        lbl.IndexOf("Core Temperatures", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        if (!core.HasValue || val > core.Value) core = val;
                    }
                }
                double? chosen = pkg ?? core;
                if (chosen.HasValue) { tempC = chosen.Value; return true; }
            }
            catch { }
            finally
            {
                if (ptr != IntPtr.Zero) Native.UnmapViewOfFile(ptr);
                Native.CloseHandle(hMap);
            }
            return false;
        }

        private static bool TryReadWindowsThermalZone(out double tempC)
        {
            tempC = 0;
            try
            {
                if (!_tzTried)
                {
                    _tzTried = true;
                    try
                    {
                        var cat = new PerformanceCounterCategory("Thermal Zone Information");
                        string[] insts = cat.GetInstanceNames();
                        var list = new List<PerformanceCounter>();
                        foreach (string inst in insts)
                        {
                            try
                            {
                                var pc = new PerformanceCounter("Thermal Zone Information", "Temperature", inst, true);
                                pc.NextValue();
                                list.Add(pc);
                            }
                            catch { }
                        }
                        _tzCounters = list.ToArray();
                    }
                    catch { _tzCounters = new PerformanceCounter[0]; }
                }
                if (_tzCounters != null && _tzCounters.Length > 0)
                {
                    double best = 0;
                    foreach (var pc in _tzCounters)
                    {
                        try
                        {
                            float k = pc.NextValue();
                            double c = k - 273.15;
                            if (c > 15 && c < 115 && c > best) best = c;
                        }
                        catch { }
                    }
                    if (best > 15) { tempC = best; return true; }
                }
            }
            catch { }
            return false;
        }

        private static bool ReadCpuTemp(out double tempC, out string source)
        {
            tempC = 0;
            source = "none";

            // 1. Cached LibreHardwareMonitor / OpenHardwareMonitor WMI
            if (!string.IsNullOrEmpty(_wmiSensorNs))
            {
                if (TryReadWmiSensorNamespace(_wmiSensorNs, out tempC))
                {
                    source = "sensor";
                    return true;
                }
                _wmiSensorNs = null;
            }
            else if ((DateTime.UtcNow - _lastWmiProbeUtc).TotalSeconds > 12.0)
            {
                _lastWmiProbeUtc = DateTime.UtcNow;
                if (TryReadWmiSensorNamespace(@"root\LibreHardwareMonitor", out tempC))
                {
                    _wmiSensorNs = @"root\LibreHardwareMonitor";
                    source = "sensor";
                    return true;
                }
                if (TryReadWmiSensorNamespace(@"root\OpenHardwareMonitor", out tempC))
                {
                    _wmiSensorNs = @"root\OpenHardwareMonitor";
                    source = "sensor";
                    return true;
                }
            }

            // 2. Official Core Temp shared memory (instant <0.1ms if running)
            if (TryReadCoreTempSharedMem(out tempC))
            {
                source = "sensor";
                return true;
            }

            // 3. Official HWiNFO64 shared memory (instant <0.1ms if running)
            if (TryReadHwInfoSharedMem(out tempC))
            {
                source = "sensor";
                return true;
            }

            // 4. Standard Windows ACPI Thermal Zone Performance Counter fallback
            if (TryReadWindowsThermalZone(out tempC))
            {
                source = "acpi";
                return true;
            }

            return false;
        }

        public static void PopulateSys(Dictionary<string, object> sys)
        {
            sys["cpuName"] = GetCpuShortName();

            double cpuTemp;
            string cpuTempSrc;
            if (ReadCpuTemp(out cpuTemp, out cpuTempSrc))
            {
                sys["cpuTempC"] = Math.Round(cpuTemp, 1);
                sys["cpuTempSource"] = cpuTempSrc;
            }
            else
            {
                sys["cpuTempC"] = null;
                sys["cpuTempSource"] = "none";
            }

            lock (_lock)
            {
                EnsureNvml();
                if (_nvmlReady && _nvmlDev != IntPtr.Zero)
                {
                    try
                    {
                        NvmlUtilization util;
                        NvmlMemory mem;
                        uint temp;
                        bool uOk = nvmlDeviceGetUtilizationRates(_nvmlDev, out util) == 0;
                        bool mOk = nvmlDeviceGetMemoryInfo(_nvmlDev, out mem) == 0;
                        bool tOk = nvmlDeviceGetTemperature(_nvmlDev, 0, out temp) == 0;
                        double usedGb = mOk ? mem.used / 1073741824.0 : 0;
                        double totalGb = mOk ? mem.total / 1073741824.0 : 0;
                        int vramPct = (mOk && mem.total > 0) ? (int)Math.Round((double)mem.used * 100.0 / mem.total) : 0;

                        sys["gpuAvailable"] = true;
                        sys["gpuName"] = _gpuShortName;
                        sys["gpuFullName"] = _gpuFullName;
                        sys["gpuPct"] = uOk ? (int)util.gpu : 0;
                        sys["vramUsedGb"] = Math.Round(usedGb, 2);
                        sys["vramTotalGb"] = Math.Round(totalGb, 1);
                        sys["vramPct"] = vramPct;
                        sys["gpuTempC"] = tOk ? (object)(int)temp : null;
                        return;
                    }
                    catch { }
                }
            }
            sys["gpuAvailable"] = false;
            sys["gpuName"] = "";
            sys["gpuPct"] = 0;
            sys["vramUsedGb"] = 0.0;
            sys["vramTotalGb"] = 0.0;
            sys["vramPct"] = 0;
            sys["gpuTempC"] = null;
        }
    }

    // ==================== TELEMETRY READER ====================
    internal static class TelemetryReader
    {
        private static ulong _prevIdle, _prevKernel, _prevUser;
        private static bool _hasSysSample = false;

        private static Dictionary<int, TimeSpan> _prevAgProcTime = new Dictionary<int, TimeSpan>();
        private static Dictionary<int, TimeSpan> _prevClaudeProcTime = new Dictionary<int, TimeSpan>();
        private static Dictionary<int, TimeSpan> _prevChatgptProcTime = new Dictionary<int, TimeSpan>();
        private static Dictionary<int, TimeSpan> _prevGeminiProcTime = new Dictionary<int, TimeSpan>();
        private static DateTime _prevAgWall = DateTime.UtcNow;
        private static int _cpuCores = Math.Max(1, Environment.ProcessorCount);
        private static readonly object _aiHwndLock = new object();
        private static readonly Dictionary<string, IntPtr> _lastAiHwnds = new Dictionary<string, IntPtr>();
        private static DateTime _lastAiHwndRefreshUtc = DateTime.MinValue;

        public static Dictionary<string, IntPtr> GetAiHwndsSnapshot(bool forceRefresh = false)
        {
            bool stale;
            lock (_aiHwndLock)
            {
                stale = forceRefresh || (DateTime.UtcNow - _lastAiHwndRefreshUtc).TotalSeconds > 5.0;
            }
            if (stale) RefreshAiHwndsFast();
            lock (_aiHwndLock)
            {
                return new Dictionary<string, IntPtr>(_lastAiHwnds, StringComparer.OrdinalIgnoreCase);
            }
        }

        public static void RefreshAiHwndsFast()
        {
            try
            {
                var pidToName = new Dictionary<int, string>();
                foreach (var p in Process.GetProcesses())
                {
                    try { pidToName[p.Id] = p.ProcessName ?? ""; }
                    catch { }
                    finally { try { p.Dispose(); } catch { } }
                }

                IntPtr agHwnd = IntPtr.Zero, claudeHwnd = IntPtr.Zero, chatgptHwnd = IntPtr.Zero, geminiHwnd = IntPtr.Zero;
                IntPtr fgHwnd = Native.GetForegroundWindow();

                Native.EnumWindows((hWnd, lParam) =>
                {
                    try
                    {
                        if (!Native.IsWindowVisible(hWnd)) return true;
                        int len = Native.GetWindowTextLengthW(hWnd);
                        if (len <= 0 || len > 512) return true;
                        var sb = new StringBuilder(len + 2);
                        Native.GetWindowTextW(hWnd, sb, sb.Capacity);
                        string title = sb.ToString().Trim();
                        if (string.IsNullOrEmpty(title)) return true;

                        uint pidU;
                        Native.GetWindowThreadProcessId(hWnd, out pidU);
                        string procName = "";
                        pidToName.TryGetValue((int)pidU, out procName);
                        procName = procName ?? "";
                        if (procName.Equals("Knit", StringComparison.OrdinalIgnoreCase) || title.StartsWith("Knit —", StringComparison.OrdinalIgnoreCase))
                            return true;

                        bool isFg = (hWnd == fgHwnd);
                        bool isBrowser = IsBrowserProcess(procName);
                        string browserMatchedProv = isBrowser ? ResolveActiveBrowserProvider(hWnd, title) : null;

                        if (procName.Equals("Antigravity", StringComparison.OrdinalIgnoreCase) ||
                            procName.Equals("agy", StringComparison.OrdinalIgnoreCase))
                        {
                            if (agHwnd == IntPtr.Zero || isFg) agHwnd = hWnd;
                        }
                        else if (procName.Equals("Claude", StringComparison.OrdinalIgnoreCase) ||
                                 browserMatchedProv == "claude")
                        {
                            if (claudeHwnd == IntPtr.Zero || isFg) claudeHwnd = hWnd;
                        }
                        else if (procName.Equals("ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                                 procName.StartsWith("OpenAI.ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                                 browserMatchedProv == "chatgpt")
                        {
                            if (chatgptHwnd == IntPtr.Zero || isFg) chatgptHwnd = hWnd;
                        }
                        else if (procName.Equals("Gemini", StringComparison.OrdinalIgnoreCase) ||
                                 browserMatchedProv == "gemini")
                        {
                            if (geminiHwnd == IntPtr.Zero || isFg) geminiHwnd = hWnd;
                        }
                    }
                    catch { }
                    return true;
                }, IntPtr.Zero);

                lock (_aiHwndLock)
                {
                    _lastAiHwnds["antigravity"] = agHwnd;
                    _lastAiHwnds["claude"] = claudeHwnd;
                    _lastAiHwnds["chatgpt"] = chatgptHwnd;
                    _lastAiHwnds["gemini"] = geminiHwnd;
                    _lastAiHwndRefreshUtc = DateTime.UtcNow;
                }
            }
            catch { }
        }

        public static bool FocusOrOpenAi(string provider, string fallbackUrl)
        {
            string key = (provider ?? "").Trim().ToLowerInvariant();
            IntPtr target = IntPtr.Zero;
            lock (_aiHwndLock)
            {
                if (_lastAiHwnds.ContainsKey(key)) target = _lastAiHwnds[key];
            }
            if (target != IntPtr.Zero && Native.IsWindowVisible(target))
            {
                try
                {
                    if (Native.IsIconic(target)) Native.ShowWindow(target, Native.SW_RESTORE);
                    Native.SetForegroundWindow(target);
                    return true;
                }
                catch { }
            }
            // Defense-in-depth strict allowlist of official AI web URLs only!
            if (!string.IsNullOrEmpty(fallbackUrl) && (
                string.Equals(fallbackUrl, "https://claude.ai", StringComparison.OrdinalIgnoreCase)
                || string.Equals(fallbackUrl, "https://chatgpt.com", StringComparison.OrdinalIgnoreCase)
                || string.Equals(fallbackUrl, "https://gemini.google.com", StringComparison.OrdinalIgnoreCase)
            ))
            {
                try
                {
                    Process.Start(new ProcessStartInfo(fallbackUrl) { UseShellExecute = true });
                    return true;
                }
                catch { }
            }
            return false;
        }

        private static bool IsBrowserProcess(string procName)
        {
            if (string.IsNullOrEmpty(procName)) return false;
            string n = procName.ToLowerInvariant();
            return n == "chrome" || n == "brave" || n == "msedge" || n == "firefox"
                || n == "opera" || n == "vivaldi" || n == "arc" || n == "zen"
                || n == "waterfox" || n == "chromium" || n == "msedgewebview2"
                || n == "comet" || n == "thorium" || n == "floorp" || n == "librewolf"
                || n == "browser" || n == "maxthon" || n == "helium" || n == "dia"
                || n == "atlas" || n == "supermium" || n == "chrome_proxy"
                || n == "edge" || n == "chrome_beta" || n == "chrome_dev" || n == "chrome_canary";
        }

        private static string PrettyAppName(string procName)
        {
            if (string.IsNullOrEmpty(procName)) return "App";
            string n = procName.ToLowerInvariant();
            if (n == "chrome") return "Google Chrome";
            if (n == "brave") return "Brave";
            if (n == "msedge") return "Microsoft Edge";
            if (n == "firefox") return "Firefox";
            if (n == "opera") return "Opera";
            if (n == "vivaldi") return "Vivaldi";
            if (n == "arc") return "Arc";
            if (n == "claude") return "Claude Desktop";
            if (n == "chatgpt") return "ChatGPT Desktop";
            if (n == "antigravity" || n == "agy") return "Antigravity";
            return procName;
        }

        private static bool ContainsWord(string text, string word)
        {
            if (string.IsNullOrEmpty(text) || string.IsNullOrEmpty(word)) return false;
            int idx = 0;
            while ((idx = text.IndexOf(word, idx, StringComparison.OrdinalIgnoreCase)) >= 0)
            {
                bool leftOk = (idx == 0) || !char.IsLetterOrDigit(text[idx - 1]);
                int end = idx + word.Length;
                bool rightOk = (end >= text.Length) || !char.IsLetterOrDigit(text[end]);
                if (leftOk && rightOk) return true;
                idx += word.Length;
            }
            return false;
        }

        private sealed class BrowserWindowRef
        {
            public IntPtr Hwnd;
            public string ProcName;
            public string AppLabel;
            public string Title;
            public bool Foreground;
        }

        private sealed class BrowserAiHit
        {
            public string Provider;
            public string Title;
            public string AppLabel;
            public IntPtr Hwnd;
            public bool Foreground;
        }

        private static readonly int _myPid = Process.GetCurrentProcess().Id;
        private static readonly object _browserAiLock = new object();
        private static List<BrowserAiHit> _cachedBrowserAiHits = new List<BrowserAiHit>();
        private static readonly Dictionary<string, string> _knownBrowserTabTitles = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<IntPtr, string> _activeBrowserUrlByHwnd = new Dictionary<IntPtr, string>();
        private static readonly Dictionary<IntPtr, string> _activeBrowserProvByHwnd = new Dictionary<IntPtr, string>();
        private static DateTime _lastBrowserAiScanUtc = DateTime.MinValue;
        private static int _browserAiScanBusy = 0;

        public static bool IsBrowserHwndAllowedForProvider(IntPtr hwnd, string provider)
        {
            if (hwnd == IntPtr.Zero || string.IsNullOrEmpty(provider)) return false;
            try
            {
                uint pidU;
                Native.GetWindowThreadProcessId(hwnd, out pidU);
                string procName = "";
                try
                {
                    using (var p = Process.GetProcessById((int)pidU)) procName = p.ProcessName ?? "";
                }
                catch { }
                if (!IsBrowserProcess(procName)) return true; // Native desktop app (Antigravity / Claude / ChatGPT)
                lock (_browserAiLock)
                {
                    string activeProv;
                    if (_activeBrowserProvByHwnd.TryGetValue(hwnd, out activeProv))
                    {
                        return string.Equals(activeProv, provider, StringComparison.OrdinalIgnoreCase);
                    }
                }
                // If URL has not been read yet, require strict title match on the active browser window
                int len = Native.GetWindowTextLengthW(hwnd);
                if (len <= 0 || len > 512) return false;
                var sb = new StringBuilder(len + 2);
                Native.GetWindowTextW(hwnd, sb, sb.Capacity);
                string tProv = MatchAiProviderFromTabTitle(sb.ToString());
                return string.Equals(tProv, provider, StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }

        private static string ResolveActiveBrowserProvider(IntPtr hwnd, string windowTitle)
        {
            // Strict URL-first truth: if UIA already read the live active URL of this browser window,
            // NEVER let an unrelated site (like Airtm, Outlier, YouTube, etc.) match via title!
            lock (_browserAiLock)
            {
                string verifiedProv;
                if (_activeBrowserProvByHwnd.TryGetValue(hwnd, out verifiedProv))
                {
                    return string.IsNullOrEmpty(verifiedProv) ? null : verifiedProv;
                }
            }
            return MatchAiProviderFromTabTitle(windowTitle);
        }

        private static bool IsGenericTabTitle(string cleanTitle)
        {
            if (string.IsNullOrEmpty(cleanTitle)) return true;
            string t = cleanTitle.Trim();
            if (t.Length < 6) return true;
            string low = t.ToLowerInvariant();
            string[] genericWords = new string[] {
                "home", "dashboard", "tasks", "task", "inbox", "login", "log in", "sign in", "sign up",
                "settings", "profile", "account", "overview", "projects", "workspace", "activity",
                "notifications", "messages", "wallet", "balance", "support", "help", "search",
                "new chat", "chats", "chat", "airtm", "outlier", "remotasks", "scale", "paypal", "wise"
            };
            foreach (var g in genericWords)
            {
                if (low == g || low.StartsWith(g + " - ", StringComparison.Ordinal) || low.EndsWith(" - " + g, StringComparison.Ordinal))
                    return true;
            }
            return false;
        }

        private static void RememberKnownBrowserTab(string cleanTitle, string prov)
        {
            if (string.IsNullOrEmpty(cleanTitle) || string.IsNullOrEmpty(prov)) return;
            if (IsNonAiWebSiteTitle(cleanTitle) || IsGenericTabTitle(cleanTitle)) return;
            lock (_browserAiLock)
            {
                if (_knownBrowserTabTitles.Count > 250) _knownBrowserTabTitles.Clear();
                _knownBrowserTabTitles[cleanTitle] = prov;
            }
        }

        private static void ForgetKnownBrowserTab(string cleanTitle)
        {
            if (string.IsNullOrEmpty(cleanTitle)) return;
            lock (_browserAiLock)
            {
                _knownBrowserTabTitles.Remove(cleanTitle);
            }
        }

        private static string ExtractUrlHost(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim();
            if (s.IndexOf(' ') >= 0 || s.Length > 2048) return "";
            int schemeIdx = s.IndexOf("://", StringComparison.Ordinal);
            if (schemeIdx >= 0)
            {
                string scheme = s.Substring(0, schemeIdx).ToLowerInvariant();
                if (scheme != "http" && scheme != "https") return "";
                s = s.Substring(schemeIdx + 3);
            }
            int slash = s.IndexOfAny(new char[] { '/', '?', '#' });
            if (slash >= 0) s = s.Substring(0, slash);
            int at = s.LastIndexOf('@');
            if (at >= 0) s = s.Substring(at + 1);
            int colon = s.IndexOf(':');
            if (colon >= 0) s = s.Substring(0, colon);
            s = s.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(s) || s.IndexOf('.') < 1 || s.EndsWith(".", StringComparison.Ordinal)) return "";
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '.';
                if (!ok) return "";
            }
            return s;
        }

        private static bool LooksLikeAddressBar(AutomationElement el)
        {
            if (el == null) return false;
            try
            {
                string name = (el.Current.Name ?? "").ToLowerInvariant();
                string autoId = (el.Current.AutomationId ?? "").ToLowerInvariant();
                if (autoId.Contains("url") || autoId.Contains("address") || autoId.Contains("omnibox")) return true;
                if (name.Contains("address") || name.Contains("search bar") || name.Contains("url")
                    || name.Contains("العنوان") || name.Contains("شريط العنوان"))
                    return true;
            }
            catch { }
            return false;
        }

        private static string MatchAiProviderFromUrl(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return null;
            string host = ExtractUrlHost(raw);
            if (string.IsNullOrEmpty(host) || host.IndexOf('.') < 0) return null;
            if (host == "chatgpt.com" || host.EndsWith(".chatgpt.com", StringComparison.Ordinal)
                || host == "chat.openai.com")
                return "chatgpt";
            if (host == "claude.ai" || host.EndsWith(".claude.ai", StringComparison.Ordinal)
                || host == "console.anthropic.com")
                return "claude";
            if (host == "gemini.google.com" || host == "aistudio.google.com")
                return "gemini";
            return null;
        }

        private static string StripBrowserTitleSuffix(string title)
        {
            if (string.IsNullOrEmpty(title)) return "";
            string t = title.Trim();
            string[] sfx = new string[] {
                " - Brave", " — Brave", " – Brave",
                " - Google Chrome", " — Google Chrome", " – Google Chrome",
                " - Microsoft Edge", " — Microsoft Edge", " – Microsoft Edge",
                " - Mozilla Firefox", " — Mozilla Firefox", " – Mozilla Firefox",
                " - Opera", " — Opera", " - Vivaldi", " - Arc", " - Chromium", " - Zen Browser"
            };
            bool changed = true;
            int guard = 0;
            while (changed && guard++ < 6)
            {
                changed = false;
                foreach (var s in sfx)
                {
                    if (t.EndsWith(s, StringComparison.OrdinalIgnoreCase))
                    {
                        t = t.Substring(0, t.Length - s.Length).Trim();
                        changed = true;
                        break;
                    }
                }
                // Strip Chromium / Brave / Edge UIA live tab status decorations:
                // e.g. " - Memory usage - 428 MB", " - High memory usage - 1.2 GB", " - Audio playing", " - Audio muted"
                string[] cutMarkers = new string[] {
                    " - High memory usage", " - Memory usage",
                    " - Audio playing", " - Audio muted", " - Audio",
                    " - Playing media", " - Muted", " - Sleeping tab", " - Inactive tab"
                };
                foreach (var mk in cutMarkers)
                {
                    int idx = t.LastIndexOf(mk, StringComparison.OrdinalIgnoreCase);
                    if (idx > 0)
                    {
                        t = t.Substring(0, idx).Trim();
                        changed = true;
                        break;
                    }
                }
            }
            return t;
        }

        private static string StripLeadingNotificationCount(string t)
        {
            if (string.IsNullOrEmpty(t)) return "";
            string s = t.Trim();
            if (s.Length >= 4 && s[0] == '(')
            {
                int close = s.IndexOf(')');
                if (close > 1 && close <= 6)
                {
                    bool allDigits = true;
                    for (int i = 1; i < close; i++)
                    {
                        char c = s[i];
                        if (!char.IsDigit(c) && c != '+') { allDigits = false; break; }
                    }
                    if (allDigits) return s.Substring(close + 1).Trim();
                }
            }
            return s;
        }

        private static bool IsNonAiWebSiteTitle(string cleanTitle)
        {
            if (string.IsNullOrEmpty(cleanTitle)) return true;
            string low = cleanTitle.Trim().ToLowerInvariant();
            if (low == "new tab" || low == "home" || low == "settings" || low == "history"
                || low == "downloads" || low == "extensions" || low == "bookmarks"
                || low == "brave" || low == "google" || low == "youtube")
                return true;

            string[] blockedSuffixes = new string[] {
                " - youtube", " | youtube", " — youtube", " – youtube", ": youtube",
                " - google search", " - brave search", " - bing", " - duckduckgo", " - yahoo search", " - yandex",
                " - reddit", " : reddit", " | reddit", " — reddit",
                " / x", " - x", " | x", " - twitter", " | twitter",
                " - facebook", " | facebook", " - instagram", " | instagram",
                " | tiktok", " - tiktok", " - twitch", " | twitch",
                " - wikipedia", " — wikipedia", " | wikipedia",
                " · github", " - github", " | github",
                " - stack overflow", " - stack exchange",
                " | linkedin", " - linkedin", " | medium", " - medium", " - substack",
                " | hacker news", " | product hunt",
                " - discord", " | discord", " - whatsapp", " - telegram",
                " - netflix", " - spotify", " - soundcloud", " - amazon",
                " - udemy", " - coursera", " - quora", " - pinterest", " - imdb",
                " - notion", " - figma", " - canva", " - gmail",
                " - google docs", " - google sheets", " - google slides", " - google drive",
                " - airtm", " | airtm", " - outlier", " | outlier", " — outlier",
                " - remotasks", " | remotasks", " - upwork", " | upwork", " - fiverr", " - paypal", " - payoneer", " - binance"
            };
            foreach (var bs in blockedSuffixes)
            {
                if (low.EndsWith(bs, StringComparison.Ordinal)) return true;
            }
            if (low == "airtm" || low == "outlier" || low == "remotasks"
                || low.Contains(" : r/") || low.Contains(" - r/") || low.Contains(" on x:")
                || low.Contains("youtube.com") || low.Contains("youtu.be")
                || low.Contains("reddit.com") || low.Contains("github.com")
                || low.Contains("wikipedia.org") || low.Contains("stackoverflow.com")
                || low.Contains("airtm.com") || low.Contains("outlier.ai") || low.Contains("remotasks.com"))
                return true;
            return false;
        }

        private static bool MatchesBrandExactOrSuffix(string clean, string brand)
        {
            if (string.IsNullOrEmpty(clean) || string.IsNullOrEmpty(brand)) return false;
            if (clean.Equals(brand, StringComparison.OrdinalIgnoreCase)) return true;
            string[] seps = new string[] { " - ", " | ", " — ", " – ", " · " };
            foreach (var sep in seps)
            {
                if (clean.EndsWith(sep + brand, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string MatchAiProviderFromTabTitle(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return null;
            string clean = StripLeadingNotificationCount(StripBrowserTitleSuffix(raw));
            if (string.IsNullOrEmpty(clean) || IsNonAiWebSiteTitle(clean)) return null;

            // Check bare domain loading titles first (e.g. "claude.ai/new", "chatgpt.com")
            string hostProv = MatchAiProviderFromUrl(clean);
            if (hostProv != null) return hostProv;

            // Strict exact-or-official-site-suffix matching ONLY — NEVER match arbitrary pages,
            // Airtm, Outlier, YouTube videos, articles, or search queries!
            if (MatchesBrandExactOrSuffix(clean, "ChatGPT")
                || MatchesBrandExactOrSuffix(clean, "OpenAI Codex")
                || clean.StartsWith("ChatGPT - ", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("ChatGPT — ", StringComparison.OrdinalIgnoreCase))
                return "chatgpt";

            if (MatchesBrandExactOrSuffix(clean, "Claude")
                || clean.StartsWith("Claude - ", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("Claude — ", StringComparison.OrdinalIgnoreCase))
                return "claude";

            if (MatchesBrandExactOrSuffix(clean, "Google Gemini")
                || MatchesBrandExactOrSuffix(clean, "Google AI Studio")
                || clean.Equals("Gemini", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("Google Gemini - ", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("Google Gemini — ", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("Google AI Studio - ", StringComparison.OrdinalIgnoreCase)
                || clean.StartsWith("Google AI Studio | ", StringComparison.OrdinalIgnoreCase))
                return "gemini";

            return null;
        }

        private static void TriggerBrowserAiScanAsync(List<BrowserWindowRef> browsers)
        {
            if (browsers == null || browsers.Count == 0)
            {
                lock (_browserAiLock)
                {
                    _cachedBrowserAiHits = new List<BrowserAiHit>();
                    _activeBrowserUrlByHwnd.Clear();
                    _activeBrowserProvByHwnd.Clear();
                }
                return;
            }
            if ((DateTime.UtcNow - _lastBrowserAiScanUtc).TotalMilliseconds < 3500) return;
            if (Interlocked.CompareExchange(ref _browserAiScanBusy, 1, 0) != 0) return;
            _lastBrowserAiScanUtc = DateTime.UtcNow;

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    var hits = new List<BrowserAiHit>();
                    var seenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    var nextActiveUrls = new Dictionary<IntPtr, string>();
                    var nextActiveProvs = new Dictionary<IntPtr, string>();

                    foreach (var bw in browsers)
                    {
                        if (bw.Hwnd == IntPtr.Zero || !Native.IsWindowVisible(bw.Hwnd)) continue;
                        try
                        {
                            var root = AutomationElement.FromHandle(bw.Hwnd);
                            if (root == null) continue;

                            // Fast browser-chrome BFS (skips descending into ControlType.Document DOM so scan completes in <15ms!)
                            // Reads the REAL active URL (whether AI or non-AI like Airtm/Outlier!) from Document ValuePattern & Address Bar Edit,
                            // plus collects all visible TabItem names.
                            string docUrl = "";
                            string barUrl = "";
                            var openTabNames = new List<string>();
                            try
                            {
                                var walker = TreeWalker.ControlViewWalker;
                                var queue = new Queue<AutomationElement>();
                                queue.Enqueue(root);
                                int visited = 0;
                                while (queue.Count > 0 && visited < 420)
                                {
                                    var node = queue.Dequeue();
                                    visited++;
                                    ControlType ct = null;
                                    try { ct = node.Current.ControlType; } catch { continue; }

                                    if (ct == ControlType.Document)
                                    {
                                        if (string.IsNullOrEmpty(docUrl))
                                        {
                                            try
                                            {
                                                object pObj;
                                                if (node.TryGetCurrentPattern(ValuePattern.Pattern, out pObj))
                                                {
                                                    string v = (((ValuePattern)pObj).Current.Value ?? "").Trim();
                                                    if (!string.IsNullOrEmpty(ExtractUrlHost(v))) docUrl = v;
                                                }
                                            }
                                            catch { }
                                        }
                                        // NEVER descend into web page DOM (thousands of nodes)
                                        continue;
                                    }

                                    if (ct == ControlType.Edit && string.IsNullOrEmpty(barUrl))
                                    {
                                        try
                                        {
                                            object pObj;
                                            if (node.TryGetCurrentPattern(ValuePattern.Pattern, out pObj))
                                            {
                                                string v = (((ValuePattern)pObj).Current.Value ?? "").Trim();
                                                if (!string.IsNullOrEmpty(ExtractUrlHost(v)) && (LooksLikeAddressBar(node) || v.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || v.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
                                                {
                                                    barUrl = v;
                                                }
                                            }
                                        }
                                        catch { }
                                    }
                                    else if (ct == ControlType.TabItem)
                                    {
                                        try
                                        {
                                            string tn = (node.Current.Name ?? "").Trim();
                                            if (!string.IsNullOrEmpty(tn)) openTabNames.Add(tn);
                                        }
                                        catch { }
                                        continue;
                                    }

                                    try
                                    {
                                        var child = walker.GetFirstChild(node);
                                        int cc = 0;
                                        while (child != null && cc < 80)
                                        {
                                            queue.Enqueue(child);
                                            child = walker.GetNextSibling(child);
                                            cc++;
                                        }
                                    }
                                    catch { }
                                }
                            }
                            catch { }

                            string cleanWinTitle = StripLeadingNotificationCount(StripBrowserTitleSuffix(bw.Title));
                            // Prefer Document ValuePattern (actual active page URL), fallback to Address Bar URL
                            string activeUrl = !string.IsNullOrEmpty(docUrl) ? docUrl : barUrl;
                            bool hasVerifiedActiveUrl = !string.IsNullOrEmpty(activeUrl);
                            string urlProv = hasVerifiedActiveUrl ? MatchAiProviderFromUrl(activeUrl) : null;

                            if (hasVerifiedActiveUrl)
                            {
                                // STRICT URL TRUTH: we know the exact active website host!
                                // If it is airtm.com, outlier.ai, google.com, etc., urlProv is NULL and active tab is REJECTED!
                                nextActiveUrls[bw.Hwnd] = activeUrl;
                                nextActiveProvs[bw.Hwnd] = urlProv ?? "";
                                if (urlProv != null)
                                {
                                    RememberKnownBrowserTab(cleanWinTitle, urlProv);
                                }
                                else
                                {
                                    ForgetKnownBrowserTab(cleanWinTitle);
                                }
                            }
                            else
                            {
                                // Minimized or non-UIA browser where URL wasn't exposed: fall back ONLY to strict official brand title
                                urlProv = MatchAiProviderFromTabTitle(cleanWinTitle);
                                nextActiveProvs[bw.Hwnd] = urlProv ?? "";
                            }

                            if (urlProv != null)
                            {
                                string k = urlProv + "|" + bw.AppLabel + "|" + cleanWinTitle;
                                if (seenKeys.Add(k))
                                {
                                    hits.Add(new BrowserAiHit
                                    {
                                        Provider = urlProv,
                                        Title = !string.IsNullOrEmpty(cleanWinTitle) ? cleanWinTitle : bw.Title,
                                        AppLabel = bw.AppLabel,
                                        Hwnd = bw.Hwnd,
                                        Foreground = bw.Foreground
                                    });
                                }
                            }

                            // 2) Match open background TabItems strictly via official title OR previously URL-verified titles
                            // (ZERO blind Chromium SQLite/SNSS byte-window scanning!)
                            if (openTabNames.Count > 0)
                            {
                                for (int i = 0; i < openTabNames.Count && i < 80; i++)
                                {
                                    string cleanTab = StripLeadingNotificationCount(StripBrowserTitleSuffix(openTabNames[i]));
                                    if (string.IsNullOrEmpty(cleanTab) || IsNonAiWebSiteTitle(cleanTab)) continue;

                                    bool isThisActiveTab = !string.IsNullOrEmpty(cleanWinTitle)
                                        && cleanWinTitle.Equals(cleanTab, StringComparison.OrdinalIgnoreCase);

                                    // If this tab IS the active tab and its real URL was already verified as NON-AI (e.g. Airtm / Outlier), SKIP!
                                    if (isThisActiveTab && hasVerifiedActiveUrl && urlProv == null) continue;

                                    string prov = MatchAiProviderFromTabTitle(cleanTab);
                                    if (prov == null && !IsGenericTabTitle(cleanTab))
                                    {
                                        lock (_browserAiLock)
                                        {
                                            string knownP;
                                            if (_knownBrowserTabTitles.TryGetValue(cleanTab, out knownP)) prov = knownP;
                                        }
                                    }
                                    if (prov != null)
                                    {
                                        string k = prov + "|" + bw.AppLabel + "|" + cleanTab;
                                        if (seenKeys.Add(k))
                                        {
                                            hits.Add(new BrowserAiHit
                                            {
                                                Provider = prov,
                                                Title = cleanTab,
                                                AppLabel = bw.AppLabel,
                                                Hwnd = bw.Hwnd,
                                                Foreground = bw.Foreground && isThisActiveTab
                                            });
                                        }
                                    }
                                }
                            }
                        }
                        catch { }
                    }

                    lock (_browserAiLock)
                    {
                        _cachedBrowserAiHits = hits;
                        _activeBrowserUrlByHwnd.Clear();
                        foreach (var kv in nextActiveUrls) _activeBrowserUrlByHwnd[kv.Key] = kv.Value;
                        _activeBrowserProvByHwnd.Clear();
                        foreach (var kv in nextActiveProvs) _activeBrowserProvByHwnd[kv.Key] = kv.Value;
                    }
                }
                catch { }
                finally
                {
                    Interlocked.Exchange(ref _browserAiScanBusy, 0);
                }
            });
        }

        public static Dictionary<string, object> Sample()
        {
            var res = new Dictionary<string, object>();

            // 1. System CPU %
            double sysCpu = 0;
            Native.FILETIME idle, kernel, user;
            if (Native.GetSystemTimes(out idle, out kernel, out user))
            {
                ulong i = idle.ToUInt64(), k = kernel.ToUInt64(), u = user.ToUInt64();
                if (_hasSysSample)
                {
                    ulong dI = i - _prevIdle, dK = k - _prevKernel, dU = u - _prevUser;
                    ulong total = dK + dU;
                    if (total > 0) sysCpu = Math.Max(0, Math.Min(100, (1.0 - ((double)dI / total)) * 100.0));
                }
                _prevIdle = i; _prevKernel = k; _prevUser = u; _hasSysSample = true;
            }

            // 2. System Memory
            var mem = new Native.MEMORYSTATUSEX();
            mem.dwLength = (uint)Marshal.SizeOf(typeof(Native.MEMORYSTATUSEX));
            Native.GlobalMemoryStatusEx(ref mem);
            double totalRamGb = mem.ullTotalPhys / (1024.0 * 1024.0 * 1024.0);
            double usedRamGb = (mem.ullTotalPhys - mem.ullAvailPhys) / (1024.0 * 1024.0 * 1024.0);

            // 3. Antigravity, Claude, ChatGPT, Gemini, Discord, Self Processes
            double agUiRamMb = 0, agEngineRamMb = 0;
            int agUiCount = 0, agEngineCount = 0;
            double claudeRamMb = 0, chatgptRamMb = 0, geminiRamMb = 0;
            int claudeCount = 0, chatgptCount = 0, geminiCount = 0;
            double discordRamMb = 0;
            int discordCount = 0;
            string discordTitle = "";
            double selfRamMb = 0;
            int myPid = _myPid;

            DateTime now = DateTime.UtcNow;
            double wallSec = Math.Max(0.1, (now - _prevAgWall).TotalSeconds);
            double agCpuDeltaSec = 0, claudeCpuDeltaSec = 0, chatgptCpuDeltaSec = 0, geminiCpuDeltaSec = 0;
            var nextAgProcTime = new Dictionary<int, TimeSpan>();
            var nextClaudeProcTime = new Dictionary<int, TimeSpan>();
            var nextChatgptProcTime = new Dictionary<int, TimeSpan>();
            var nextGeminiProcTime = new Dictionary<int, TimeSpan>();
            var pidToName = new Dictionary<int, string>();
            var pidToRamMb = new Dictionary<int, double>();

            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    string name = p.ProcessName;
                    double mb = p.WorkingSet64 / (1024.0 * 1024.0);
                    pidToName[p.Id] = name;
                    pidToRamMb[p.Id] = mb;

                    if (p.Id == myPid)
                    {
                        selfRamMb = mb;
                    }
                    bool isAgUi = name.Equals("Antigravity", StringComparison.OrdinalIgnoreCase) ||
                                  name.Equals("agy", StringComparison.OrdinalIgnoreCase);
                    bool isAgEng = false;
                    if (name.StartsWith("language_server", StringComparison.OrdinalIgnoreCase))
                    {
                        try
                        {
                            string mp = (p.MainModule != null ? p.MainModule.FileName : "") ?? "";
                            if (mp.IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) >= 0
                                || mp.IndexOf("agy", StringComparison.OrdinalIgnoreCase) >= 0
                                || mp.IndexOf(".gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                isAgEng = true;
                            }
                        }
                        catch
                        {
                            // Only count inaccessible language_server if Antigravity UI process is running
                            isAgEng = agUiCount > 0;
                        }
                    }
                    bool isClaude = name.Equals("Claude", StringComparison.OrdinalIgnoreCase) ||
                                    name.Equals("claude-code", StringComparison.OrdinalIgnoreCase);
                    bool isChatgpt = name.Equals("ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                                     name.StartsWith("OpenAI.ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                                     name.Equals("codex", StringComparison.OrdinalIgnoreCase);
                    bool isGemini = name.Equals("Gemini", StringComparison.OrdinalIgnoreCase) ||
                                    name.Equals("gemini-cli", StringComparison.OrdinalIgnoreCase);

                    if (isAgUi || isAgEng)
                    {
                        if (isAgUi) { agUiRamMb += mb; agUiCount++; }
                        else { agEngineRamMb += mb; agEngineCount++; }
                        try
                        {
                            TimeSpan t = p.TotalProcessorTime;
                            nextAgProcTime[p.Id] = t;
                            TimeSpan prevT;
                            if (_prevAgProcTime.TryGetValue(p.Id, out prevT))
                            {
                                double delta = (t - prevT).TotalSeconds;
                                if (delta > 0) agCpuDeltaSec += delta;
                            }
                        }
                        catch { }
                    }
                    else if (isClaude)
                    {
                        claudeRamMb += mb; claudeCount++;
                        try
                        {
                            TimeSpan t = p.TotalProcessorTime;
                            nextClaudeProcTime[p.Id] = t;
                            TimeSpan prevT;
                            if (_prevClaudeProcTime.TryGetValue(p.Id, out prevT))
                            {
                                double delta = (t - prevT).TotalSeconds;
                                if (delta > 0) claudeCpuDeltaSec += delta;
                            }
                        }
                        catch { }
                    }
                    else if (isChatgpt)
                    {
                        chatgptRamMb += mb; chatgptCount++;
                        try
                        {
                            TimeSpan t = p.TotalProcessorTime;
                            nextChatgptProcTime[p.Id] = t;
                            TimeSpan prevT;
                            if (_prevChatgptProcTime.TryGetValue(p.Id, out prevT))
                            {
                                double delta = (t - prevT).TotalSeconds;
                                if (delta > 0) chatgptCpuDeltaSec += delta;
                            }
                        }
                        catch { }
                    }
                    else if (isGemini)
                    {
                        geminiRamMb += mb; geminiCount++;
                        try
                        {
                            TimeSpan t = p.TotalProcessorTime;
                            nextGeminiProcTime[p.Id] = t;
                            TimeSpan prevT;
                            if (_prevGeminiProcTime.TryGetValue(p.Id, out prevT))
                            {
                                double delta = (t - prevT).TotalSeconds;
                                if (delta > 0) geminiCpuDeltaSec += delta;
                            }
                        }
                        catch { }
                    }
                    else if (name.StartsWith("Discord", StringComparison.OrdinalIgnoreCase))
                    {
                        discordCount++;
                        discordRamMb += mb;
                        try
                        {
                            if (!string.IsNullOrEmpty(p.MainWindowTitle))
                            {
                                discordTitle = p.MainWindowTitle;
                            }
                        }
                        catch { }
                    }
                }
                catch { }
                finally
                {
                    try { p.Dispose(); } catch { }
                }
            }

            _prevAgProcTime = nextAgProcTime;
            _prevClaudeProcTime = nextClaudeProcTime;
            _prevChatgptProcTime = nextChatgptProcTime;
            _prevGeminiProcTime = nextGeminiProcTime;
            _prevAgWall = now;

            double denom = wallSec * _cpuCores;
            double agCpuPct = Math.Max(0, Math.Min(100, (agCpuDeltaSec / denom) * 100.0));
            double claudeCpuPct = Math.Max(0, Math.Min(100, (claudeCpuDeltaSec / denom) * 100.0));
            double chatgptCpuPct = Math.Max(0, Math.Min(100, (chatgptCpuDeltaSec / denom) * 100.0));
            double geminiCpuPct = Math.Max(0, Math.Min(100, (geminiCpuDeltaSec / denom) * 100.0));

            // 4. Lightweight EnumWindows scan (<1ms) to auto-detect Desktop Apps, PWAs & Browser Tabs for all 4 AI providers
            var agWindows = new List<Dictionary<string, object>>();
            var claudeWindows = new List<Dictionary<string, object>>();
            var chatgptWindows = new List<Dictionary<string, object>>();
            var geminiWindows = new List<Dictionary<string, object>>();
            var visibleBrowsers = new List<BrowserWindowRef>();
            bool agFg = false, claudeFg = false, chatgptFg = false, geminiFg = false;
            IntPtr agHwnd = IntPtr.Zero, claudeHwnd = IntPtr.Zero, chatgptHwnd = IntPtr.Zero, geminiHwnd = IntPtr.Zero;
            IntPtr fgHwnd = Native.GetForegroundWindow();

            Native.EnumWindows((hWnd, lParam) =>
            {
                try
                {
                    if (!Native.IsWindowVisible(hWnd)) return true;
                    int len = Native.GetWindowTextLengthW(hWnd);
                    if (len <= 0 || len > 512) return true;
                    var sb = new StringBuilder(len + 2);
                    Native.GetWindowTextW(hWnd, sb, sb.Capacity);
                    string title = sb.ToString().Trim();
                    if (string.IsNullOrEmpty(title)) return true;

                    uint pidU;
                    Native.GetWindowThreadProcessId(hWnd, out pidU);
                    int pid = (int)pidU;
                    string procName = "";
                    pidToName.TryGetValue(pid, out procName);
                    procName = procName ?? "";

                    // Ignore Knit's own window so Knit never self-detects as an AI window
                    if (procName.Equals("Knit", StringComparison.OrdinalIgnoreCase) || title.StartsWith("Knit —", StringComparison.OrdinalIgnoreCase))
                        return true;

                    bool isFg = (hWnd == fgHwnd);
                    bool isBrowser = IsBrowserProcess(procName);
                    string appLabel = PrettyAppName(procName);
                    if (isBrowser)
                    {
                        visibleBrowsers.Add(new BrowserWindowRef
                        {
                            Hwnd = hWnd,
                            ProcName = procName,
                            AppLabel = appLabel,
                            Title = title,
                            Foreground = isFg
                        });
                    }

                    string browserMatchedProv = isBrowser ? ResolveActiveBrowserProvider(hWnd, title) : null;
                    string displayTitle = isBrowser ? StripBrowserTitleSuffix(title) : title;

                    if (procName.Equals("Antigravity", StringComparison.OrdinalIgnoreCase) ||
                        procName.Equals("agy", StringComparison.OrdinalIgnoreCase))
                    {
                        if (agHwnd == IntPtr.Zero || isFg) agHwnd = hWnd;
                        if (isFg) agFg = true;
                        agWindows.Add(new Dictionary<string, object> {
                            { "title", displayTitle }, { "app", appLabel }, { "browser", false }, { "foreground", isFg }
                        });
                    }
                    else if (procName.Equals("Claude", StringComparison.OrdinalIgnoreCase) ||
                             browserMatchedProv == "claude")
                    {
                        if (claudeHwnd == IntPtr.Zero || isFg) claudeHwnd = hWnd;
                        if (isFg) claudeFg = true;
                        claudeWindows.Add(new Dictionary<string, object> {
                            { "title", displayTitle }, { "app", appLabel }, { "browser", isBrowser }, { "foreground", isFg }
                        });
                    }
                    else if (procName.Equals("ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                             procName.StartsWith("OpenAI.ChatGPT", StringComparison.OrdinalIgnoreCase) ||
                             browserMatchedProv == "chatgpt")
                    {
                        if (chatgptHwnd == IntPtr.Zero || isFg) chatgptHwnd = hWnd;
                        if (isFg) chatgptFg = true;
                        chatgptWindows.Add(new Dictionary<string, object> {
                            { "title", displayTitle }, { "app", appLabel }, { "browser", isBrowser }, { "foreground", isFg }
                        });
                    }
                    else if (procName.Equals("Gemini", StringComparison.OrdinalIgnoreCase) ||
                             browserMatchedProv == "gemini")
                    {
                        if (geminiHwnd == IntPtr.Zero || isFg) geminiHwnd = hWnd;
                        if (isFg) geminiFg = true;
                        geminiWindows.Add(new Dictionary<string, object> {
                            { "title", displayTitle }, { "app", appLabel }, { "browser", isBrowser }, { "foreground", isFg }
                        });
                    }
                }
                catch { }
                return true;
            }, IntPtr.Zero);

            // 4b. Trigger async UIA URL-bar + Open-Tab scan for Brave/Chrome/Edge/Firefox and merge cached hits (<0.1ms!)
            TriggerBrowserAiScanAsync(visibleBrowsers);
            List<BrowserAiHit> browserHits;
            lock (_browserAiLock) { browserHits = new List<BrowserAiHit>(_cachedBrowserAiHits); }
            foreach (var h in browserHits)
            {
                if (h.Hwnd != IntPtr.Zero && !Native.IsWindowVisible(h.Hwnd)) continue;
                var targetList = h.Provider == "claude" ? claudeWindows
                    : (h.Provider == "chatgpt" ? chatgptWindows : (h.Provider == "gemini" ? geminiWindows : null));
                if (targetList == null) continue;
                bool dup = false;
                foreach (var existing in targetList)
                {
                    string et = StripBrowserTitleSuffix(Convert.ToString(existing["title"]));
                    if (et.Equals(h.Title, StringComparison.OrdinalIgnoreCase)) { dup = true; break; }
                }
                if (!dup)
                {
                    targetList.Add(new Dictionary<string, object> {
                        { "title", h.Title }, { "app", h.AppLabel }, { "browser", true }, { "foreground", h.Foreground }
                    });
                }
                // Only assign browser HWND for active UIA prompt scanning when that browser's ACTIVE tab actually matches this provider!
                bool activeTabMatch = TelemetryReader.IsBrowserHwndAllowedForProvider(h.Hwnd, h.Provider);
                if (h.Provider == "claude") { if (activeTabMatch && (claudeHwnd == IntPtr.Zero || h.Foreground)) claudeHwnd = h.Hwnd; if (h.Foreground) claudeFg = true; }
                else if (h.Provider == "chatgpt") { if (activeTabMatch && (chatgptHwnd == IntPtr.Zero || h.Foreground)) chatgptHwnd = h.Hwnd; if (h.Foreground) chatgptFg = true; }
                else if (h.Provider == "gemini") { if (activeTabMatch && (geminiHwnd == IntPtr.Zero || h.Foreground)) geminiHwnd = h.Hwnd; if (h.Foreground) geminiFg = true; }
            }

            lock (_aiHwndLock)
            {
                _lastAiHwnds["antigravity"] = agHwnd;
                _lastAiHwnds["claude"] = claudeHwnd;
                _lastAiHwnds["chatgpt"] = chatgptHwnd;
                _lastAiHwnds["gemini"] = geminiHwnd;
                _lastAiHwndRefreshUtc = DateTime.UtcNow;
            }

            var ps = SystemInformation.PowerStatus;
            bool hasBattery = (ps.BatteryChargeStatus != BatteryChargeStatus.NoSystemBattery);

            var sysDict = new Dictionary<string, object> {
                { "cpu", Math.Round(sysCpu, 1) },
                { "ramUsedGb", Math.Round(usedRamGb, 2) },
                { "ramTotalGb", Math.Round(totalRamGb, 1) },
                { "ramPct", (int)mem.dwMemoryLoad },
                { "cores", _cpuCores },
                { "hasBattery", hasBattery },
                { "batteryPct", hasBattery ? (int)Math.Round(ps.BatteryLifePercent * 100) : 100 },
                { "charging", ps.PowerLineStatus == PowerLineStatus.Online },
                { "bridgeRamMb", Math.Round(selfRamMb, 1) }
            };
            HardwareSensorReader.PopulateSys(sysDict);
            res["sys"] = sysDict;

            res["antigravity"] = new Dictionary<string, object> {
                { "running", (agUiCount + agEngineCount) > 0 },
                { "cpuPct", Math.Round(agCpuPct, 1) },
                { "totalRamMb", Math.Round(agUiRamMb + agEngineRamMb, 1) },
                { "uiRamMb", Math.Round(agUiRamMb, 1) },
                { "engineRamMb", Math.Round(agEngineRamMb, 1) },
                { "uiProcesses", agUiCount },
                { "engineProcesses", agEngineCount },
                { "foreground", agFg },
                { "windows", agWindows }
            };

            res["aiProviders"] = new Dictionary<string, object> {
                { "antigravity", res["antigravity"] },
                { "claude", new Dictionary<string, object> {
                    { "running", claudeCount > 0 || claudeWindows.Count > 0 },
                    { "desktopRunning", claudeCount > 0 },
                    { "browserActive", claudeWindows.Exists(w => (bool)w["browser"]) },
                    { "foreground", claudeFg },
                    { "cpuPct", Math.Round(claudeCpuPct, 1) },
                    { "totalRamMb", Math.Round(claudeRamMb, 1) },
                    { "processes", claudeCount },
                    { "windows", claudeWindows }
                }},
                { "chatgpt", new Dictionary<string, object> {
                    { "running", chatgptCount > 0 || chatgptWindows.Count > 0 },
                    { "desktopRunning", chatgptCount > 0 },
                    { "browserActive", chatgptWindows.Exists(w => (bool)w["browser"]) },
                    { "foreground", chatgptFg },
                    { "cpuPct", Math.Round(chatgptCpuPct, 1) },
                    { "totalRamMb", Math.Round(chatgptRamMb, 1) },
                    { "processes", chatgptCount },
                    { "windows", chatgptWindows }
                }},
                { "gemini", new Dictionary<string, object> {
                    { "running", geminiCount > 0 || geminiWindows.Count > 0 },
                    { "desktopRunning", geminiCount > 0 },
                    { "browserActive", geminiWindows.Exists(w => (bool)w["browser"]) },
                    { "foreground", geminiFg },
                    { "cpuPct", Math.Round(geminiCpuPct, 1) },
                    { "totalRamMb", Math.Round(geminiRamMb, 1) },
                    { "processes", geminiCount },
                    { "windows", geminiWindows }
                }}
            };

            res["discord"] = new Dictionary<string, object> {
                { "running", discordCount > 0 },
                { "processes", discordCount },
                { "ramMb", Math.Round(discordRamMb, 1) },
                { "windowTitle", discordTitle }
            };

            return res;
        }
    }

    // ==================== SCREEN STREAMER ====================
    internal sealed class ScreenStreamer
    {
        private volatile bool _running = false;
        private readonly object _startLock = new object();
        private volatile int _monitorIndex = 0;
        private volatile int _maxWidth = 1280;
        private volatile int _fps = 20;
        private volatile int _quality = 62;
        private volatile bool _forceNext = true;
        private Thread _thread;
        private readonly Action<Dictionary<string, object>> _emit;

        public ScreenStreamer(Action<Dictionary<string, object>> emit)
        {
            _emit = emit;
        }

        public List<Dictionary<string, object>> GetMonitors()
        {
            var list = new List<Dictionary<string, object>>();
            var screens = Screen.AllScreens;
            for (int i = 0; i < screens.Length; i++)
            {
                var s = screens[i];
                list.Add(new Dictionary<string, object> {
                    { "index", i },
                    { "name", s.DeviceName },
                    { "primary", s.Primary },
                    { "x", s.Bounds.X },
                    { "y", s.Bounds.Y },
                    { "width", s.Bounds.Width },
                    { "height", s.Bounds.Height }
                });
            }
            return list;
        }

        public void Start(int monitor, int maxWidth, int fps, int quality)
        {
            Configure(monitor, maxWidth, fps, quality);
            lock (_startLock)
            {
                if (_running && _thread != null && _thread.IsAlive) return;
                _running = true;
                _forceNext = true;
                _thread = new Thread(Loop);
                _thread.IsBackground = true;
                _thread.Start();
            }
        }

        public void Configure(int monitor, int maxWidth, int fps, int quality)
        {
            _monitorIndex = monitor;
            _maxWidth = Math.Max(480, Math.Min(1920, maxWidth));
            _fps = Math.Max(4, Math.Min(30, fps));
            _quality = Math.Max(30, Math.Min(90, quality));
            _forceNext = true;
        }

        public void Stop()
        {
            _running = false;
        }

        public static void CaptureRectToGraphics(Graphics gDst, Rectangle b)
        {
            bool ok = false;
            IntPtr screenDc = Native.GetDC(IntPtr.Zero);
            if (screenDc != IntPtr.Zero)
            {
                IntPtr dstDc = gDst.GetHdc();
                try
                {
                    ok = Native.BitBlt(dstDc, 0, 0, b.Width, b.Height, screenDc, b.X, b.Y, Native.SRCCOPY_CAPTUREBLT);
                    if (!ok) ok = Native.BitBlt(dstDc, 0, 0, b.Width, b.Height, screenDc, b.X, b.Y, Native.SRCCOPY_ONLY);
                }
                finally
                {
                    gDst.ReleaseHdc(dstDc);
                    Native.ReleaseDC(IntPtr.Zero, screenDc);
                }
            }
            if (!ok)
            {
                gDst.CopyFromScreen(b.X, b.Y, 0, 0, b.Size, CopyPixelOperation.SourceCopy);
            }
        }

        private static long ComputeFastHash(byte[] data)
        {
            long h = 1469598103934665603L;
            int step = Math.Max(1, data.Length / 512);
            for (int i = 0; i < data.Length; i += step)
            {
                h ^= data[i];
                h *= 1099511628211L;
            }
            h ^= data.Length;
            return h;
        }

        private void Loop()
        {
            Bitmap srcBmp = null;
            Bitmap dstBmp = null;
            int curSrcW = 0, curSrcH = 0, curDstW = 0, curDstH = 0;
            long lastHash = 0;
            DateTime lastSent = DateTime.MinValue;
            var sw = new Stopwatch();

            try
            {
                while (_running)
                {
                    sw.Restart();
                    try
                    {
                        var screens = Screen.AllScreens;
                        int mIdx = _monitorIndex;
                        if (mIdx < 0 || mIdx >= screens.Length) mIdx = 0;
                        Rectangle b = screens[mIdx].Bounds;

                        int targetW = Math.Min(b.Width, _maxWidth);
                        int targetH = (int)Math.Round((double)b.Height * targetW / b.Width);
                        if (targetH % 2 != 0) targetH++;

                        if (srcBmp == null || curSrcW != b.Width || curSrcH != b.Height)
                        {
                            if (srcBmp != null) srcBmp.Dispose();
                            srcBmp = new Bitmap(b.Width, b.Height, PixelFormat.Format24bppRgb);
                            curSrcW = b.Width; curSrcH = b.Height;
                        }
                        if (dstBmp == null || curDstW != targetW || curDstH != targetH)
                        {
                            if (dstBmp != null) dstBmp.Dispose();
                            dstBmp = new Bitmap(targetW, targetH, PixelFormat.Format24bppRgb);
                            curDstW = targetW; curDstH = targetH;
                        }

                        using (var gSrc = Graphics.FromImage(srcBmp))
                        {
                            CaptureRectToGraphics(gSrc, b);

                            // Draw real mouse cursor if inside this monitor
                            var ci = new Native.CURSORINFO();
                            ci.cbSize = Marshal.SizeOf(typeof(Native.CURSORINFO));
                            if (Native.GetCursorInfo(out ci) && (ci.flags & Native.CURSOR_SHOWING) != 0)
                            {
                                int cx = ci.ptScreenPos.x - b.X;
                                int cy = ci.ptScreenPos.y - b.Y;
                                if (cx >= -32 && cx < b.Width + 32 && cy >= -32 && cy < b.Height + 32)
                                {
                                    Native.ICONINFO ii;
                                    if (Native.GetIconInfo(ci.hCursor, out ii))
                                    {
                                        cx -= ii.xHotspot;
                                        cy -= ii.yHotspot;
                                        if (ii.hbmMask != IntPtr.Zero) Native.DeleteObject(ii.hbmMask);
                                        if (ii.hbmColor != IntPtr.Zero) Native.DeleteObject(ii.hbmColor);
                                    }
                                    IntPtr hdc = gSrc.GetHdc();
                                    try { Native.DrawIconEx(hdc, cx, cy, ci.hCursor, 0, 0, 0, IntPtr.Zero, Native.DI_NORMAL); }
                                    finally { gSrc.ReleaseHdc(hdc); }
                                }
                            }
                        }

                        Image outImg = srcBmp;
                        if (targetW != b.Width || targetH != b.Height)
                        {
                            using (var gDst = Graphics.FromImage(dstBmp))
                            {
                                gDst.InterpolationMode = InterpolationMode.Bilinear;
                                gDst.CompositingQuality = CompositingQuality.HighSpeed;
                                gDst.SmoothingMode = SmoothingMode.None;
                                gDst.DrawImage(srcBmp, 0, 0, targetW, targetH);
                            }
                            outImg = dstBmp;
                        }

                        byte[] jpegBytes;
                        using (var ms = new MemoryStream(65536))
                        {
                            MediaController.SaveJpeg(outImg, ms, _quality);
                            jpegBytes = ms.ToArray();
                        }

                        long h = ComputeFastHash(jpegBytes);
                        bool stale = (DateTime.UtcNow - lastSent).TotalMilliseconds > 1800;
                        if (_forceNext || h != lastHash || stale)
                        {
                            _forceNext = false;
                            lastHash = h;
                            lastSent = DateTime.UtcNow;
                            _emit(new Dictionary<string, object> {
                                { "ev", "frame" },
                                { "m", mIdx },
                                { "w", targetW },
                                { "h", targetH },
                                { "d", Convert.ToBase64String(jpegBytes) }
                            });
                        }
                    }
                    catch (Exception ex)
                    {
                        if ((DateTime.UtcNow - lastSent).TotalMilliseconds > 2500)
                        {
                            lastSent = DateTime.UtcNow;
                            _emit(new Dictionary<string, object> {
                                { "ev", "stream_err" },
                                { "msg", ex.Message }
                            });
                        }
                        Thread.Sleep(400);
                    }

                    int interval = 1000 / Math.Max(1, _fps);
                    int sleepMs = interval - (int)sw.ElapsedMilliseconds;
                    if (sleepMs > 4) Thread.Sleep(sleepMs);
                }
            }
            finally
            {
                if (srcBmp != null) srcBmp.Dispose();
                if (dstBmp != null) dstBmp.Dispose();
            }
        }
    }

    // ==================== WINDOWS 10 & 11 VIRTUAL CAMERA BRIDGE (MF + DIRECTSHOW) ====================
    internal sealed class VirtualCamBridge
    {
        public const string SOURCE_CLSID = "{B5A2E580-4AB3-4506-B711-DC9E0F3B228C}";
        public const string DS_CLSID_64 = "{5C2CD55C-92AD-4999-8666-912BD3E70010}";
        public const string DS_CLSID_32 = "{5C2CD55C-92AD-4999-8666-912BD3E70020}";
        public const string DS_CAT_VIDEO = "{860BB310-5D01-11d0-BD3B-00A0C911CE86}";
        public const string FRIENDLY_NAME = "Knit Camera";
        public const string LEGACY_FRIENDLY_NAME = "NexusHub Camera";
        private const string SHARED_MEM_NAME = @"Global\BestCam_SharedMem";
        private const string MUTEX_NAME = @"Global\BestCam_Mutex";
        private const string DS_MUTEX_NAME = "UnityCapture_Mutx";
        private const string DS_WANT_NAME = "UnityCapture_Want";
        private const string DS_SENT_NAME = "UnityCapture_Sent";
        private const string DS_DATA_NAME = "UnityCapture_Data";
        private const uint MF_VERSION = 0x00020070;
        private const int CAM_W = 1920;
        private const int CAM_H = 1080;
        private const int NV12_SIZE = CAM_W * CAM_H * 3 / 2; // 3,110,400 bytes
        private const int RGBA_SIZE = CAM_W * CAM_H * 4;     // 8,294,400 bytes

        private const uint SYNCHRONIZE = 0x00100000;
        private const uint EVENT_MODIFY_STATE = 0x0002;
        private const uint FILE_MAP_WRITE = 0x0002;
        private const uint FILE_MAP_READ = 0x0004;
        private const uint WAIT_OBJECT_0 = 0x00000000;
        private const uint WAIT_ABANDONED = 0x00000080;

        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        private delegate int VCamStartFn(IntPtr pThis, IntPtr pCallback);

        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        private delegate int VCamNoArgFn(IntPtr pThis);

        private static int CallVTableStart(IntPtr pVcam)
        {
            IntPtr vtbl = Marshal.ReadIntPtr(pVcam);
            IntPtr fnPtr = Marshal.ReadIntPtr(vtbl, 36 * IntPtr.Size); // IMFVirtualCamera::Start
            var fn = (VCamStartFn)Marshal.GetDelegateForFunctionPointer(fnPtr, typeof(VCamStartFn));
            return fn(pVcam, IntPtr.Zero);
        }

        private static int CallVTableNoArg(IntPtr pVcam, int slot)
        {
            IntPtr vtbl = Marshal.ReadIntPtr(pVcam);
            IntPtr fnPtr = Marshal.ReadIntPtr(vtbl, slot * IntPtr.Size);
            var fn = (VCamNoArgFn)Marshal.GetDelegateForFunctionPointer(fnPtr, typeof(VCamNoArgFn));
            return fn(pVcam);
        }

        private static int RunOnMta(Func<int> action)
        {
            int code = -1;
            var th = new Thread(delegate()
            {
                try { code = action(); }
                catch (Exception ex) { Console.Error.WriteLine("MF Error: " + ex.Message); code = -2; }
            });
            th.SetApartmentState(ApartmentState.MTA);
            th.Start();
            th.Join(10000);
            return code;
        }

        public static int RegisterSystemCameraCli()
        {
            return RunOnMta(delegate()
            {
                int hr = Native.MFStartup(MF_VERSION, 0);
                if (hr < 0) { Console.WriteLine("MFStartup failed: 0x" + hr.ToString("X8")); return hr; }
                try
                {
                    bool supported = false;
                    hr = Native.MFIsVirtualCameraTypeSupported(0, out supported);
                    if (hr < 0 || !supported)
                    {
                        Console.WriteLine("Windows 11 Media Foundation Virtual Camera not supported (hr=0x" + hr.ToString("X8") + ")");
                        return -10;
                    }

                    // Only touch legacy "NexusHub Camera" if an older beta actually left it in the registry!
                    // On fresh PCs, NEVER call MFCreateVirtualCamera with the legacy name at all.
                    if (IsCameraNameInRegistry(LEGACY_FRIENDLY_NAME))
                    {
                        foreach (int access in new[] { 1, 0 })
                        {
                            try
                            {
                                IntPtr pOld = IntPtr.Zero;
                                if (Native.MFCreateVirtualCamera(0, 1, access, LEGACY_FRIENDLY_NAME, SOURCE_CLSID, IntPtr.Zero, 0, out pOld) >= 0 && pOld != IntPtr.Zero)
                                {
                                    try { CallVTableNoArg(pOld, 37); CallVTableNoArg(pOld, 38); }
                                    finally { Marshal.Release(pOld); }
                                }
                            }
                            catch { }
                        }
                    }

                    IntPtr pVcam = IntPtr.Zero;
                    // Type=0 (SoftwareCameraSource), Lifetime=1 (System - persists permanently!), Access=1 (AllUsers)
                    hr = Native.MFCreateVirtualCamera(0, 1, 1, FRIENDLY_NAME, SOURCE_CLSID, IntPtr.Zero, 0, out pVcam);
                    if (hr < 0 || pVcam == IntPtr.Zero)
                    {
                        Console.WriteLine("MFCreateVirtualCamera(System/AllUsers) failed: 0x" + hr.ToString("X8"));
                        return hr;
                    }
                    try
                    {
                        hr = CallVTableStart(pVcam);
                        if (hr < 0)
                        {
                            Console.WriteLine("IMFVirtualCamera::Start failed: 0x" + hr.ToString("X8"));
                            return hr;
                        }
                        Console.WriteLine("OK: Windows 11 Media Foundation Virtual Camera \"" + FRIENDLY_NAME + "\" registered permanently!");
                        return 0;
                    }
                    finally
                    {
                        Marshal.Release(pVcam);
                    }
                }
                finally
                {
                    Native.MFShutdown();
                }
            });
        }

        public static int UnregisterSystemCameraCli()
        {
            return RunOnMta(delegate()
            {
                int hr = Native.MFStartup(MF_VERSION, 0);
                if (hr < 0) return hr;
                try
                {
                    var names = new List<string> { FRIENDLY_NAME };
                    if (IsCameraNameInRegistry(LEGACY_FRIENDLY_NAME)) names.Add(LEGACY_FRIENDLY_NAME);
                    foreach (string camName in names)
                    {
                        foreach (int access in new[] { 1, 0 })
                        {
                            IntPtr pVcam = IntPtr.Zero;
                            hr = Native.MFCreateVirtualCamera(0, 1, access, camName, SOURCE_CLSID, IntPtr.Zero, 0, out pVcam);
                            if (hr >= 0 && pVcam != IntPtr.Zero)
                            {
                                try
                                {
                                    CallVTableNoArg(pVcam, 37); // Stop
                                    hr = CallVTableNoArg(pVcam, 38); // Remove
                                    Console.WriteLine("Removed System Virtual Camera \"" + camName + "\" (access=" + access + ", hr=0x" + hr.ToString("X8") + ")");
                                }
                                finally { Marshal.Release(pVcam); }
                            }
                        }
                    }
                    return 0;
                }
                finally
                {
                    Native.MFShutdown();
                }
            });
        }

        private readonly object _memLock = new object();
        private IntPtr _hMutex = IntPtr.Zero;
        private IntPtr _hMap = IntPtr.Zero;
        private IntPtr _pBuf = IntPtr.Zero;
        private IntPtr _sessionVcam = IntPtr.Zero;
        private bool _mfStarted = false;

        // Windows 10 DirectShow (UnityCaptureFilter) shared memory handles & buffers
        private IntPtr _dsWantHandle = IntPtr.Zero;
        private IntPtr _dsMutex = IntPtr.Zero;
        private IntPtr _dsSent = IntPtr.Zero;
        private IntPtr _dsMap = IntPtr.Zero;
        private IntPtr _dsBuf = IntPtr.Zero;
        private byte[] _rgbaScratch = null;
        private byte[] _standbyRgba = null;
        private DateTime _lastDsStandbyPushUtc = DateTime.MinValue;
        private DateTime _lastDsWantSignalUtc = DateTime.MinValue;
        private Thread _standbyThread = null;

        private byte[] _nv12Scratch = null;
        private byte[] _nv12TransformBuf = null;
        private bool _nv12TransformClearedForPortrait = false;
        private int[] _rot90SrcX = null;
        private int[] _rot90SrcY = null;
        private int[] _rot270SrcX = null;
        private int[] _rot270SrcY = null;
        private volatile bool _camMirror = false;
        private volatile int _camRotate = 0;
        private byte[] _standbyNv12 = null;
        private bool _standbyPushed = false;
        private int _lastSrcW = 0, _lastSrcH = 0;
        private int _fitDx = 0, _fitDy = 0, _fitDw = CAM_W, _fitDh = CAM_H;
        private int[] _xOffMap = null;
        private int[] _yIdxMap = null;
        private volatile bool _pipeRunning = false;
        private Thread _pipeThread = null;
        private NamedPipeServerStream _activePipe = null;

        private readonly object _queueLock = new object();
        private string _pendingJpegB64 = null;
        private volatile bool _workerRunning = false;
        private long _framesPushed = 0;
        private DateTime _lastLiveFrameUtc = DateTime.MinValue;
        private DateTime _lastActiveConsumerUtc = DateTime.MinValue;

        private static bool IsComDllRegistered(out string dllPath)
        {
            dllPath = "";
            try
            {
                using (var baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                using (var key = baseKey.OpenSubKey(@"SOFTWARE\Classes\CLSID\" + SOURCE_CLSID + @"\InprocServer32"))
                {
                    if (key == null) return false;
                    dllPath = Convert.ToString(key.GetValue("") ?? "");
                    return !string.IsNullOrEmpty(dllPath) && File.Exists(dllPath) &&
                           dllPath.IndexOf(@"\Users\", StringComparison.OrdinalIgnoreCase) < 0;
                }
            }
            catch { return false; }
        }

        private static bool IsCameraNameInRegistry(string targetName)
        {
            if (string.IsNullOrEmpty(targetName)) return false;
            const string kscamPath = @"SYSTEM\CurrentControlSet\Control\DeviceClasses\{e5323777-f976-4f5b-9b55-b94699c46e44}";
            try
            {
                using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                using (var dk = hk.OpenSubKey(kscamPath))
                {
                    if (dk == null) return false;
                    foreach (string sub in dk.GetSubKeyNames())
                    {
                        using (var sk = dk.OpenSubKey(sub))
                        {
                            if (sk == null) continue;
                            if (Convert.ToString(sk.GetValue("FriendlyName") ?? "").IndexOf(targetName, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                            foreach (string child in sk.GetSubKeyNames())
                            {
                                using (var csk = sk.OpenSubKey(child))
                                {
                                    if (csk == null) continue;
                                    if (Convert.ToString(csk.GetValue("FriendlyName") ?? "").IndexOf(targetName, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                                    using (var dp = csk.OpenSubKey("Device Parameters"))
                                    {
                                        if (dp != null && Convert.ToString(dp.GetValue("FriendlyName") ?? "").IndexOf(targetName, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch { }
            return false;
        }

        private static bool IsSystemCameraInRegistry()
        {
            return IsCameraNameInRegistry(FRIENDLY_NAME);
        }

        private static bool IsDirectShowRegistered(out string deviceName, out string dllPath)
        {
            deviceName = "";
            dllPath = "";
            try
            {
                var checks = new[]
                {
                    new { View = RegistryView.Registry64, Clsid = DS_CLSID_64 },
                    new { View = RegistryView.Registry32, Clsid = DS_CLSID_32 },
                };
                foreach (var c in checks)
                {
                    using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, c.View))
                    using (var inproc = hk.OpenSubKey(@"SOFTWARE\Classes\CLSID\" + c.Clsid + @"\InprocServer32"))
                    {
                        if (inproc == null) continue;
                        string p = Convert.ToString(inproc.GetValue("") ?? "");
                        if (string.IsNullOrEmpty(p) || !File.Exists(p)) continue;
                        dllPath = p;
                        using (var inst = hk.OpenSubKey(@"SOFTWARE\Classes\CLSID\" + DS_CAT_VIDEO + @"\Instance\" + c.Clsid))
                        {
                            string fn = inst != null ? Convert.ToString(inst.GetValue("FriendlyName") ?? "") : "";
                            deviceName = !string.IsNullOrEmpty(fn) ? fn : FRIENDLY_NAME;
                        }
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private static int GetWindowsBuildNumber()
        {
            try
            {
                using (var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion"))
                {
                    if (k != null)
                    {
                        int b;
                        if (int.TryParse(Convert.ToString(k.GetValue("CurrentBuildNumber") ?? "0"), out b)) return b;
                    }
                }
            }
            catch { }
            return 0;
        }

        public static Dictionary<string, object> CheckDriverInstalled()
        {
            string dllPath;
            bool comOk = IsComDllRegistered(out dllPath);
            bool mfOk = comOk && IsSystemCameraInRegistry();
            if (mfOk)
            {
                return new Dictionary<string, object>
                {
                    { "installed", true },
                    { "comRegistered", true },
                    { "dllPath", dllPath },
                    { "deviceName", FRIENDLY_NAME },
                    { "backend", "Windows 11 Media Foundation (NV12)" },
                };
            }

            string dsName, dsDll;
            if (IsDirectShowRegistered(out dsName, out dsDll))
            {
                return new Dictionary<string, object>
                {
                    { "installed", true },
                    { "comRegistered", true },
                    { "dllPath", dsDll },
                    { "deviceName", string.IsNullOrEmpty(dsName) ? FRIENDLY_NAME : dsName },
                    { "backend", "Windows 10 DirectShow (RGBA)" },
                };
            }

            return new Dictionary<string, object>
            {
                { "installed", false },
                { "comRegistered", comOk },
                { "dllPath", dllPath },
                { "deviceName", "" },
                { "backend", GetWindowsBuildNumber() >= 22000 ? "Windows 11 Media Foundation (NV12)" : "Windows 10 DirectShow (RGBA)" },
            };
        }

        public void WarmEvent()
        {
            lock (_memLock) { EnsureDirectShowWantEventLocked(); }
            StartNv12PipeServer();
            StartStandbyKeeper();
            // Safety fallback on Windows 11 ONLY: if MF DLL is registered in Program Files but System camera wasn't created yet,
            // publish a zero-admin CurrentUser Session virtual camera automatically!
            string dllPath;
            string dsName, dsDll;
            if (GetWindowsBuildNumber() >= 22000 && IsComDllRegistered(out dllPath) && !IsSystemCameraInRegistry() && !IsDirectShowRegistered(out dsName, out dsDll))
            {
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        if (Native.MFStartup(MF_VERSION, 0) >= 0)
                        {
                            _mfStarted = true;
                            IntPtr pVcam;
                            if (Native.MFCreateVirtualCamera(0, 0, 0, FRIENDLY_NAME, SOURCE_CLSID, IntPtr.Zero, 0, out pVcam) >= 0 && pVcam != IntPtr.Zero)
                            {
                                if (CallVTableStart(pVcam) >= 0) _sessionVcam = pVcam;
                                else Marshal.Release(pVcam);
                            }
                        }
                    }
                    catch { }
                });
            }
        }

        private void EnsureDirectShowWantEventLocked()
        {
            if (_dsWantHandle != IntPtr.Zero) return;
            // Grant Everyone + All Application Packages + Low Integrity so standard, elevated, AND sandboxed
            // (Discord / Chrome / Edge / Electron / Teams) capture processes can ALWAYS open UnityCapture_Want!
            string[] sddls = new[]
            {
                "D:(A;;GA;;;WD)(A;;GA;;;AC)S:(ML;;NW;;;LW)",
                "D:(A;;GA;;;WD)S:(ML;;NW;;;LW)",
            };
            foreach (string sddl in sddls)
            {
                IntPtr pSd = IntPtr.Zero;
                try
                {
                    uint sdSize = 0;
                    if (Native.ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, 1, out pSd, out sdSize) && pSd != IntPtr.Zero)
                    {
                        var sa = new Native.SECURITY_ATTRIBUTES
                        {
                            nLength = Marshal.SizeOf(typeof(Native.SECURITY_ATTRIBUTES)),
                            lpSecurityDescriptor = pSd,
                            bInheritHandle = false,
                        };
                        IntPtr h = Native.CreateEventW(ref sa, false, false, DS_WANT_NAME);
                        if (h != IntPtr.Zero)
                        {
                            _dsWantHandle = h;
                            return;
                        }
                    }
                }
                catch { }
                finally
                {
                    if (pSd != IntPtr.Zero) Native.LocalFree(pSd);
                }
            }
            try
            {
                _dsWantHandle = Native.CreateEventW(IntPtr.Zero, false, false, DS_WANT_NAME);
            }
            catch { }
        }

        private void CloseDirectShowHandlesLocked()
        {
            if (_dsBuf != IntPtr.Zero) { Native.UnmapViewOfFile(_dsBuf); _dsBuf = IntPtr.Zero; }
            if (_dsMap != IntPtr.Zero) { Native.CloseHandle(_dsMap); _dsMap = IntPtr.Zero; }
            if (_dsSent != IntPtr.Zero) { Native.CloseHandle(_dsSent); _dsSent = IntPtr.Zero; }
            if (_dsMutex != IntPtr.Zero) { Native.CloseHandle(_dsMutex); _dsMutex = IntPtr.Zero; }
            // Keep _dsWantHandle open for WinBridge's lifetime so UnityCaptureFilter ALWAYS finds
            // UnityCapture_Want on its very first Receive() call and creates UnityCapture_Sent + UnityCapture_Data!
        }

        private bool OpenDirectShowHandlesLocked()
        {
            EnsureDirectShowWantEventLocked();
            if (_dsBuf != IntPtr.Zero) return true;

            IntPtr hMut = Native.OpenMutexW(SYNCHRONIZE, false, DS_MUTEX_NAME);
            if (hMut == IntPtr.Zero) return false;

            uint wr = Native.WaitForSingleObject(hMut, 120);
            bool locked = (wr == WAIT_OBJECT_0 || wr == WAIT_ABANDONED);
            if (!locked)
            {
                Native.CloseHandle(hMut);
                return false;
            }

            IntPtr hSent = IntPtr.Zero;
            IntPtr hMap = IntPtr.Zero;
            IntPtr pBuf = IntPtr.Zero;
            try
            {
                hSent = Native.OpenEventW(EVENT_MODIFY_STATE, false, DS_SENT_NAME);
                hMap = Native.OpenFileMappingW(FILE_MAP_READ | FILE_MAP_WRITE, false, DS_DATA_NAME);
                if (hSent != IntPtr.Zero && hMap != IntPtr.Zero)
                {
                    pBuf = Native.MapViewOfFile(hMap, FILE_MAP_READ | FILE_MAP_WRITE, 0, 0, UIntPtr.Zero);
                }
            }
            catch { }
            finally
            {
                // CRITICAL: Always release mutex BEFORE closing any handle so Discord/OBS NEVER deadlocks!
                Native.ReleaseMutex(hMut);
            }

            if (pBuf == IntPtr.Zero)
            {
                if (hMap != IntPtr.Zero) Native.CloseHandle(hMap);
                if (hSent != IntPtr.Zero) Native.CloseHandle(hSent);
                Native.CloseHandle(hMut);
                return false;
            }

            _dsMutex = hMut;
            _dsSent = hSent;
            _dsMap = hMap;
            _dsBuf = pBuf;
            _lastDsWantSignalUtc = DateTime.UtcNow;
            return true;
        }

        private static unsafe void ConvertBitmapToRgbaBottomUp(Bitmap bmp, byte[] dst)
        {
            var rect = new Rectangle(0, 0, CAM_W, CAM_H);
            var bd = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                byte* scan0 = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int rowBytes = CAM_W * 4;
                fixed (byte* pDst = dst)
                {
                    for (int y = 0; y < CAM_H; y++)
                    {
                        byte* src = scan0 + y * stride;
                        byte* dRow = pDst + (CAM_H - 1 - y) * rowBytes;
                        for (int x = 0; x < CAM_W; x++)
                        {
                            int o = x << 2;
                            dRow[o]     = src[o + 2]; // R
                            dRow[o + 1] = src[o + 1]; // G
                            dRow[o + 2] = src[o];     // B
                            dRow[o + 3] = 255;        // A
                        }
                    }
                }
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private byte[] GetStandbyRgbaBottomUp()
        {
            if (_standbyRgba != null) return _standbyRgba;
            var buf = new byte[RGBA_SIZE];
            using (var bmp = RenderStandbyBitmap())
            {
                ConvertBitmapToRgbaBottomUp(bmp, buf);
            }
            _standbyRgba = buf;
            return _standbyRgba;
        }

        private unsafe void ConvertNv12ToRgbaBottomUpParallel(byte[] nv12)
        {
            if (_rgbaScratch == null) _rgbaScratch = new byte[RGBA_SIZE];
            int uvBase = CAM_W * CAM_H;
            int rowBytes = CAM_W * 4;
            fixed (byte* pSrcFixed = nv12)
            fixed (byte* pDstFixed = _rgbaScratch)
            {
                IntPtr srcPtr = new IntPtr(pSrcFixed);
                IntPtr dstPtr = new IntPtr(pDstFixed);
                Parallel.For(0, CAM_H, delegate(int y)
                {
                    byte* pSrc = (byte*)srcPtr.ToPointer();
                    byte* pDst = (byte*)dstPtr.ToPointer();
                    byte* yRow = pSrc + y * CAM_W;
                    byte* uvRow = pSrc + uvBase + (y >> 1) * CAM_W;
                    byte* dRow = pDst + (CAM_H - 1 - y) * rowBytes;
                    for (int x = 0; x < CAM_W; x++)
                    {
                        int yv = yRow[x] - 16;
                        if (yv < 0) yv = 0;
                        int uvo = x & ~1;
                        int u = uvRow[uvo] - 128;
                        int v = uvRow[uvo + 1] - 128;
                        int c = 298 * yv;
                        int r = (c + 459 * v + 128) >> 8;
                        int g = (c - 55 * u - 136 * v + 128) >> 8;
                        int b = (c + 541 * u + 128) >> 8;
                        if (r < 0) r = 0; else if (r > 255) r = 255;
                        if (g < 0) g = 0; else if (g > 255) g = 255;
                        if (b < 0) b = 0; else if (b > 255) b = 255;
                        int o = x << 2;
                        dRow[o]     = (byte)r;
                        dRow[o + 1] = (byte)g;
                        dRow[o + 2] = (byte)b;
                        dRow[o + 3] = 255;
                    }
                });
            }
        }

        private unsafe void ConvertRaw24ToRgbaBottomUpParallel(Bitmap raw)
        {
            if (_rgbaScratch == null)
            {
                _rgbaScratch = new byte[RGBA_SIZE];
                for (int i = 3; i < RGBA_SIZE; i += 4) _rgbaScratch[i] = 255;
            }
            int srcW = raw.Width, srcH = raw.Height;
            EnsureScaleTables(srcW, srcH);

            var rect = new Rectangle(0, 0, srcW, srcH);
            var bd = raw.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                IntPtr scan0Ptr = bd.Scan0;
                int srcStride = bd.Stride;
                int dx = _fitDx, dy = _fitDy, dw = _fitDw, dh = _fitDh;
                int[] xMap = _xOffMap;
                int[] yMap = _yIdxMap;
                int rowBytes = CAM_W * 4;
                fixed (byte* pDstFixed = _rgbaScratch)
                {
                    IntPtr dstBasePtr = new IntPtr(pDstFixed);
                    Parallel.For(0, dh, delegate(int ry)
                    {
                        byte* scan0 = (byte*)scan0Ptr.ToPointer();
                        byte* pDst = (byte*)dstBasePtr.ToPointer();
                        byte* sRow = scan0 + (long)yMap[ry] * srcStride;
                        int dstY = CAM_H - 1 - (dy + ry);
                        byte* dRow = pDst + dstY * rowBytes + (dx << 2);
                        for (int x = 0; x < dw; x++)
                        {
                            int ox = xMap[x];
                            int o = x << 2;
                            dRow[o]     = sRow[ox + 2]; // R
                            dRow[o + 1] = sRow[ox + 1]; // G
                            dRow[o + 2] = sRow[ox];     // B
                            dRow[o + 3] = 255;          // A
                        }
                    });
                }
            }
            finally
            {
                raw.UnlockBits(bd);
            }
        }

        private bool WriteDirectShowRgbaLocked(byte[] rgba, bool closeAfter)
        {
            if (!OpenDirectShowHandlesLocked()) return false;
            bool locked = false;
            bool failed = false;
            try
            {
                uint maxSize = (uint)Marshal.ReadInt32(_dsBuf, 0);
                if (maxSize < (uint)RGBA_SIZE) return false;
                uint wr = Native.WaitForSingleObject(_dsMutex, 80);
                locked = (wr == WAIT_OBJECT_0 || wr == WAIT_ABANDONED);
                if (!locked) return false;

                Marshal.WriteInt32(_dsBuf, 4, CAM_W);   // width
                Marshal.WriteInt32(_dsBuf, 8, CAM_H);   // height
                Marshal.WriteInt32(_dsBuf, 12, CAM_W);  // stride (pixels)
                Marshal.WriteInt32(_dsBuf, 16, 0);      // FORMAT_UINT8 (RGBA8)
                Marshal.WriteInt32(_dsBuf, 20, 1);      // RESIZEMODE_LINEAR (auto-adapts to Discord/Chrome/OBS!)
                Marshal.WriteInt32(_dsBuf, 24, 0);      // MIRRORMODE_DISABLED
                Marshal.WriteInt32(_dsBuf, 28, 10000);  // timeout ms
                Marshal.Copy(rgba, 0, new IntPtr(_dsBuf.ToInt64() + 32), RGBA_SIZE);

                Native.ReleaseMutex(_dsMutex);
                locked = false;
                Native.SetEvent(_dsSent);
                if (_dsWantHandle != IntPtr.Zero && Native.WaitForSingleObject(_dsWantHandle, 0) == WAIT_OBJECT_0)
                {
                    _lastDsWantSignalUtc = DateTime.UtcNow;
                }
                return true;
            }
            catch
            {
                failed = true;
                return false;
            }
            finally
            {
                if (locked && _dsMutex != IntPtr.Zero) Native.ReleaseMutex(_dsMutex);
                if (failed || closeAfter) CloseDirectShowHandlesLocked();
            }
        }

        private void StartStandbyKeeper()
        {
            if (_standbyThread != null) return;
            _standbyThread = new Thread(delegate()
            {
                while (_pipeRunning)
                {
                    bool dsBusy = false;
                    try
                    {
                        bool liveActive = (DateTime.UtcNow - _lastLiveFrameUtc).TotalSeconds < 3.5;
                        lock (_memLock)
                        {
                            if (!liveActive)
                            {
                                // Keep Windows 10 DirectShow Standby card crisp whenever Discord/Chrome has Knit Camera open while idle!
                                if (OpenDirectShowHandlesLocked())
                                {
                                    dsBusy = true;
                                    WriteDirectShowRgbaLocked(GetStandbyRgbaBottomUp(), true);
                                    _lastDsStandbyPushUtc = DateTime.UtcNow;
                                    _lastActiveConsumerUtc = DateTime.UtcNow;
                                }
                            }
                            else if (_dsBuf != IntPtr.Zero)
                            {
                                // Release DirectShow shared memory cleanly if Discord closed Knit Camera mid-stream
                                if (_dsWantHandle != IntPtr.Zero && Native.WaitForSingleObject(_dsWantHandle, 0) == WAIT_OBJECT_0)
                                    _lastDsWantSignalUtc = DateTime.UtcNow;
                                else if ((DateTime.UtcNow - _lastDsWantSignalUtc).TotalSeconds > 1.8)
                                    CloseDirectShowHandlesLocked();
                            }
                        }
                    }
                    catch { }
                    Thread.Sleep(dsBusy ? 200 : 110);
                }
            });
            _standbyThread.IsBackground = true;
            _standbyThread.Start();
        }

        private void CloseHandlesLocked()
        {
            if (_pBuf != IntPtr.Zero) { Native.UnmapViewOfFile(_pBuf); _pBuf = IntPtr.Zero; }
            if (_hMap != IntPtr.Zero) { Native.CloseHandle(_hMap); _hMap = IntPtr.Zero; }
            if (_hMutex != IntPtr.Zero) { Native.CloseHandle(_hMutex); _hMutex = IntPtr.Zero; }
        }

        private bool OpenHandlesLocked()
        {
            if (_pBuf != IntPtr.Zero) return true;
            _hMap = Native.OpenFileMappingW(FILE_MAP_READ | FILE_MAP_WRITE, false, SHARED_MEM_NAME);
            if (_hMap == IntPtr.Zero) return false;
            _pBuf = Native.MapViewOfFile(_hMap, FILE_MAP_READ | FILE_MAP_WRITE, 0, 0, UIntPtr.Zero);
            if (_pBuf == IntPtr.Zero)
            {
                Native.CloseHandle(_hMap);
                _hMap = IntPtr.Zero;
                return false;
            }
            if (_hMutex == IntPtr.Zero)
            {
                _hMutex = Native.OpenMutexW(SYNCHRONIZE, false, MUTEX_NAME);
            }
            return true;
        }

        private static unsafe void ConvertBitmapToNv12(Bitmap bmp, byte[] dst)
        {
            var rect = new Rectangle(0, 0, CAM_W, CAM_H);
            var bd = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                byte* scan0 = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int uvBase = CAM_W * CAM_H;

                fixed (byte* pDst = dst)
                {
                    for (int y = 0; y < CAM_H; y += 2)
                    {
                        byte* src0 = scan0 + y * stride;
                        byte* src1 = scan0 + (y + 1) * stride;
                        byte* yOut0 = pDst + y * CAM_W;
                        byte* yOut1 = pDst + (y + 1) * CAM_W;
                        byte* uvOut = pDst + uvBase + (y >> 1) * CAM_W;

                        for (int x = 0; x < CAM_W; x += 2)
                        {
                            int sx0 = x << 2;
                            int sx1 = sx0 + 4;

                            int b00 = src0[sx0],     g00 = src0[sx0 + 1], r00 = src0[sx0 + 2];
                            int b01 = src0[sx1],     g01 = src0[sx1 + 1], r01 = src0[sx1 + 2];
                            int b10 = src1[sx0],     g10 = src1[sx0 + 1], r10 = src1[sx0 + 2];
                            int b11 = src1[sx1],     g11 = src1[sx1 + 1], r11 = src1[sx1 + 2];

                            // BT.709 limited range Y [16..235]
                            yOut0[x]     = (byte)(((47 * r00 + 157 * g00 + 16 * b00 + 128) >> 8) + 16);
                            yOut0[x + 1] = (byte)(((47 * r01 + 157 * g01 + 16 * b01 + 128) >> 8) + 16);
                            yOut1[x]     = (byte)(((47 * r10 + 157 * g10 + 16 * b10 + 128) >> 8) + 16);
                            yOut1[x + 1] = (byte)(((47 * r11 + 157 * g11 + 16 * b11 + 128) >> 8) + 16);

                            int rA = (r00 + r01 + r10 + r11 + 2) >> 2;
                            int gA = (g00 + g01 + g10 + g11 + 2) >> 2;
                            int bA = (b00 + b01 + b10 + b11 + 2) >> 2;

                            int u = ((-26 * rA - 86 * gA + 112 * bA + 128) >> 8) + 128;
                            int v = ((112 * rA - 102 * gA - 10 * bA + 128) >> 8) + 128;
                            if (u < 16) u = 16; else if (u > 240) u = 240;
                            if (v < 16) v = 16; else if (v > 240) v = 240;

                            uvOut[x]     = (byte)u;
                            uvOut[x + 1] = (byte)v;
                        }
                    }
                }
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static GraphicsPath CreateRoundedRectPath(float x, float y, float w, float h, float r)
        {
            float d = r * 2f;
            var path = new GraphicsPath();
            path.AddArc(x, y, d, d, 180, 90);
            path.AddArc(x + w - d, y, d, d, 270, 90);
            path.AddArc(x + w - d, y + h - d, d, d, 0, 90);
            path.AddArc(x, y + h - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static string FindKnitIconPng()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory ?? "";
                string[] candidates = new[]
                {
                    Path.GetFullPath(Path.Combine(exeDir, @"..\public\knit-icon-512.png")),
                    Path.GetFullPath(Path.Combine(exeDir, @"..\public\knit-icon.png")),
                    Path.GetFullPath(Path.Combine(exeDir, @"..\build\assets\knit-512.png")),
                    Path.GetFullPath(Path.Combine(exeDir, @"public\knit-icon-512.png")),
                };
                foreach (string p in candidates)
                {
                    if (File.Exists(p)) return p;
                }
            }
            catch { }
            return null;
        }

        public static Bitmap RenderStandbyBitmap()
        {
            var bmp = new Bitmap(CAM_W, CAM_H, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;

                // 1. Midnight Sumi-e obsidian gradient backdrop
                using (var bg = new LinearGradientBrush(
                    new Rectangle(0, 0, CAM_W, CAM_H),
                    Color.FromArgb(11, 9, 9),
                    Color.FromArgb(20, 14, 15),
                    135f))
                {
                    var cb = new ColorBlend(3);
                    cb.Colors = new[] { Color.FromArgb(10, 8, 9), Color.FromArgb(24, 15, 17), Color.FromArgb(11, 9, 10) };
                    cb.Positions = new[] { 0.0f, 0.52f, 1.0f };
                    bg.InterpolationColors = cb;
                    g.FillRectangle(bg, 0, 0, CAM_W, CAM_H);
                }

                // 2. Crimson Moon ambient radial aura centered behind the Knit emblem
                using (var auraPath = new GraphicsPath())
                {
                    auraPath.AddEllipse(460, -80, 1000, 1000);
                    using (var auraBrush = new PathGradientBrush(auraPath))
                    {
                        auraBrush.CenterPoint = new PointF(960, 390);
                        auraBrush.CenterColor = Color.FromArgb(72, 212, 38, 52);
                        auraBrush.SurroundColors = new[] { Color.FromArgb(0, 200, 35, 44) };
                        g.FillPath(auraBrush, auraPath);
                    }
                }

                // 3. Soft Sumi-e layered mist mountains across the lower horizon
                using (var mtnBack = new GraphicsPath())
                {
                    mtnBack.AddBezier(0, 900, 340, 770, 620, 835, 960, 795);
                    mtnBack.AddBezier(960, 795, 1320, 755, 1610, 845, 1920, 785);
                    mtnBack.AddLine(1920, 1080, 0, 1080);
                    mtnBack.CloseFigure();
                    using (var mb = new SolidBrush(Color.FromArgb(90, 8, 6, 7))) g.FillPath(mb, mtnBack);
                }
                using (var mtnFront = new GraphicsPath())
                {
                    mtnFront.AddBezier(0, 965, 420, 875, 760, 945, 1140, 895);
                    mtnFront.AddBezier(1140, 895, 1480, 850, 1730, 930, 1920, 885);
                    mtnFront.AddLine(1920, 1080, 0, 1080);
                    mtnFront.CloseFigure();
                    using (var mf = new SolidBrush(Color.FromArgb(145, 6, 5, 6))) g.FillPath(mf, mtnFront);
                    using (var ridgePen = new Pen(Color.FromArgb(46, 224, 51, 60), 2f)) g.DrawPath(ridgePen, mtnFront);
                }

                // 4. Subtle floating Crimson Sakura / ember motes
                int[][] embers = new[]
                {
                    new[] { 310, 240, 7, 110 }, new[] { 460, 610, 5, 75 }, new[] { 650, 190, 4, 85 },
                    new[] { 1310, 210, 6, 105 }, new[] { 1490, 540, 5, 80 }, new[] { 1610, 290, 8, 95 },
                    new[] { 240, 720, 4, 65 }, new[] { 1690, 690, 5, 75 }
                };
                foreach (var e in embers)
                {
                    using (var eb = new SolidBrush(Color.FromArgb(e[3], 232, 59, 74)))
                        g.FillEllipse(eb, e[0], e[1], e[2], e[2]);
                }

                // 5. Minimalist viewfinder corner brackets
                using (var cornerPen = new Pen(Color.FromArgb(62, 245, 237, 224), 3f))
                using (var accentCornerPen = new Pen(Color.FromArgb(140, 224, 51, 60), 3f))
                {
                    int m = 64, len = 46;
                    g.DrawLines(accentCornerPen, new[] { new Point(m, m + len), new Point(m, m), new Point(m + len, m) });
                    g.DrawLines(cornerPen, new[] { new Point(CAM_W - m - len, m), new Point(CAM_W - m, m), new Point(CAM_W - m, m + len) });
                    g.DrawLines(cornerPen, new[] { new Point(m, CAM_H - m - len), new Point(m, CAM_H - m), new Point(m + len, CAM_H - m) });
                    g.DrawLines(accentCornerPen, new[] { new Point(CAM_W - m - len, CAM_H - m), new Point(CAM_W - m, CAM_H - m), new Point(CAM_W - m, CAM_H - m - len) });
                }

                // 6. Delicate Ensō halo rings behind Knit logo
                using (var ensoPen = new Pen(Color.FromArgb(30, 245, 237, 224), 4f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                using (var rimPen = new Pen(Color.FromArgb(95, 224, 51, 60), 2.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                {
                    g.DrawArc(ensoPen, 804, 210, 312, 312, -25, 305);
                    g.DrawArc(rimPen, 822, 228, 276, 276, 135, 215);
                }

                // 7. Official Knit Logo Emblem (load embedded resource or knit-icon-512.png or exact vector fallback!)
                int logoSize = 204;
                int logoX = (CAM_W - logoSize) / 2;
                int logoY = 264;
                bool drewPng = false;
                try
                {
                    using (var resStream = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("knit-icon-512.png"))
                    {
                        if (resStream != null)
                        {
                            using (var iconBmp = new Bitmap(resStream))
                            using (var clipPath = CreateRoundedRectPath(logoX, logoY, logoSize, logoSize, 46))
                            {
                                var st = g.Save();
                                g.SetClip(clipPath);
                                g.DrawImage(iconBmp, logoX, logoY, logoSize, logoSize);
                                g.Restore(st);
                                using (var framePen = new Pen(Color.FromArgb(145, 224, 51, 60), 3f))
                                    g.DrawPath(framePen, clipPath);
                                drewPng = true;
                            }
                        }
                    }
                }
                catch { }
                string iconPath = drewPng ? null : FindKnitIconPng();
                if (!drewPng && !string.IsNullOrEmpty(iconPath))
                {
                    try
                    {
                        using (var iconBmp = new Bitmap(iconPath))
                        using (var clipPath = CreateRoundedRectPath(logoX, logoY, logoSize, logoSize, 46))
                        {
                            var st = g.Save();
                            g.SetClip(clipPath);
                            g.DrawImage(iconBmp, logoX, logoY, logoSize, logoSize);
                            g.Restore(st);
                            using (var framePen = new Pen(Color.FromArgb(145, 224, 51, 60), 3f))
                                g.DrawPath(framePen, clipPath);
                            drewPng = true;
                        }
                    }
                    catch { }
                }
                if (!drewPng)
                {
                    using (var cardPath = CreateRoundedRectPath(logoX, logoY, logoSize, logoSize, 46))
                    using (var cardFill = new LinearGradientBrush(new Rectangle(logoX, logoY, logoSize, logoSize), Color.FromArgb(34, 27, 24), Color.FromArgb(13, 10, 9), 135f))
                    using (var cardPen = new Pen(Color.FromArgb(165, 200, 35, 44), 3.5f))
                    {
                        g.FillPath(cardFill, cardPath);
                        g.DrawPath(cardPen, cardPath);
                    }
                    using (var sunBrush = new SolidBrush(Color.FromArgb(208, 38, 48)))
                        g.FillEllipse(sunBrush, logoX + 82, logoY + 44, 82, 82);
                    using (var kPen = new Pen(Color.FromArgb(248, 243, 233), 18f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                    {
                        g.DrawLine(kPen, logoX + 66, logoY + 50, logoX + 66, logoY + 154);
                        g.DrawLines(kPen, new[] { new Point(logoX + 140, logoY + 52), new Point(logoX + 76, logoY + 102), new Point(logoX + 142, logoY + 154) });
                    }
                    using (var silkPen = new Pen(Color.FromArgb(238, 66, 76), 7f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        g.DrawLine(silkPen, logoX + 56, logoY + 104, logoX + 106, logoY + 104);
                }

                // 8. Clean Warm Parchment Typography
                using (var titleFont = new Font("Segoe UI", 60, FontStyle.Bold))
                using (var subFont = new Font("Segoe UI", 27, FontStyle.Regular))
                using (var pillFont = new Font("Segoe UI Semibold", 16, FontStyle.Bold))
                using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                using (var ivoryBrush = new SolidBrush(Color.FromArgb(247, 241, 227)))
                using (var dimBrush = new SolidBrush(Color.FromArgb(196, 185, 170)))
                using (var pillTextBrush = new SolidBrush(Color.FromArgb(228, 217, 202)))
                {
                    g.DrawString("Knit Camera", titleFont, ivoryBrush, new RectangleF(0, 520, CAM_W, 92), sf);
                    g.DrawString("Connect your phone to go live", subFont, dimBrush, new RectangleF(0, 618, CAM_W, 52), sf);

                    // 9. Dark glass status pill badge
                    int pillW = 468, pillH = 52;
                    int pillX = (CAM_W - pillW) / 2, pillY = 708;
                    using (var pillPath = CreateRoundedRectPath(pillX, pillY, pillW, pillH, 26))
                    using (var pillFill = new SolidBrush(Color.FromArgb(215, 24, 18, 19)))
                    using (var pillBorder = new Pen(Color.FromArgb(95, 224, 51, 60), 1.8f))
                    using (var dotBrush = new SolidBrush(Color.FromArgb(232, 59, 74)))
                    using (var dotGlow = new SolidBrush(Color.FromArgb(75, 232, 59, 74)))
                    {
                        g.FillPath(pillFill, pillPath);
                        g.DrawPath(pillBorder, pillPath);
                        g.FillEllipse(dotGlow, pillX + 24, pillY + 15, 22, 22);
                        g.FillEllipse(dotBrush, pillX + 29, pillY + 20, 12, 12);
                        g.DrawString("STANDBY   •   KNIT v1.0.1 BETA", pillFont, pillTextBrush, new RectangleF(pillX + 38, pillY + 1, pillW - 44, pillH), sf);
                    }
                }
            }
            return bmp;
        }

        private byte[] GetStandbyNv12()
        {
            if (_standbyNv12 != null) return _standbyNv12;
            var buf = new byte[NV12_SIZE];
            using (var bmp = RenderStandbyBitmap())
            {
                ConvertBitmapToNv12(bmp, buf);
            }
            _standbyNv12 = buf;
            return _standbyNv12;
        }

        private bool WriteNv12Locked(byte[] nv12, bool closeAfter)
        {
            if (!OpenHandlesLocked()) return false;
            bool locked = false;
            bool failed = false;
            try
            {
                if (_hMutex != IntPtr.Zero)
                {
                    uint wr = Native.WaitForSingleObject(_hMutex, 25);
                    locked = (wr == WAIT_OBJECT_0 || wr == WAIT_ABANDONED);
                }
                long curIdx = Marshal.ReadInt64(_pBuf, 16);
                long nextIdx = curIdx + 1;
                if (nextIdx <= 0) nextIdx = 1;

                Marshal.WriteInt32(_pBuf, 0, CAM_W);
                Marshal.WriteInt32(_pBuf, 4, CAM_H);
                Marshal.WriteInt32(_pBuf, 8, CAM_W);
                Marshal.WriteInt32(_pBuf, 12, NV12_SIZE);
                Marshal.Copy(nv12, 0, new IntPtr(_pBuf.ToInt64() + 24), NV12_SIZE);
                Marshal.WriteInt64(_pBuf, 16, nextIdx);
                return true;
            }
            catch
            {
                failed = true;
                return false;
            }
            finally
            {
                if (locked && _hMutex != IntPtr.Zero) Native.ReleaseMutex(_hMutex);
                if (failed || closeAfter) CloseHandlesLocked();
            }
        }

        public Dictionary<string, object> GetStatus()
        {
            var st = CheckDriverInstalled();
            bool liveActive = (DateTime.UtcNow - _lastLiveFrameUtc).TotalSeconds < 5.0;
            bool activeConsumer = false;

            lock (_memLock)
            {
                if (liveActive)
                {
                    activeConsumer = (_pBuf != IntPtr.Zero) || (_dsBuf != IntPtr.Zero) || (DateTime.UtcNow - _lastActiveConsumerUtc).TotalSeconds < 3.5;
                }
                else
                {
                    // Release cached handles when phone is idle so FrameServer / DirectShow apps can cleanly close when Discord exits!
                    CloseHandlesLocked();
                    CloseDirectShowHandlesLocked();
                    if (OpenHandlesLocked())
                    {
                        activeConsumer = true;
                        _lastActiveConsumerUtc = DateTime.UtcNow;
                        long idx = Marshal.ReadInt64(_pBuf, 16);
                        if (idx == 0 || !_standbyPushed)
                        {
                            WriteNv12Locked(GetStandbyNv12(), true);
                            _standbyPushed = true;
                        }
                        else
                        {
                            CloseHandlesLocked();
                        }
                    }
                    else if (OpenDirectShowHandlesLocked())
                    {
                        activeConsumer = true;
                        _lastActiveConsumerUtc = DateTime.UtcNow;
                        if ((DateTime.UtcNow - _lastDsStandbyPushUtc).TotalSeconds > 1.0)
                        {
                            WriteDirectShowRgbaLocked(GetStandbyRgbaBottomUp(), true);
                            _lastDsStandbyPushUtc = DateTime.UtcNow;
                        }
                        else
                        {
                            CloseDirectShowHandlesLocked();
                        }
                    }
                    else
                    {
                        _standbyPushed = false;
                    }
                }
            }

            if (_sessionVcam != IntPtr.Zero)
            {
                st["installed"] = true;
                st["deviceName"] = FRIENDLY_NAME;
            }
            st["connected"] = activeConsumer;
            st["activeConsumer"] = activeConsumer;
            st["framesPushed"] = _framesPushed;
            return st;
        }

        public void StopBroadcast()
        {
            lock (_queueLock) { _pendingJpegB64 = null; }
            lock (_memLock)
            {
                _lastLiveFrameUtc = DateTime.MinValue;
                if (OpenHandlesLocked())
                {
                    WriteNv12Locked(GetStandbyNv12(), true);
                    _standbyPushed = true;
                }
                else
                {
                    CloseHandlesLocked();
                    _standbyPushed = false;
                }
                if (OpenDirectShowHandlesLocked())
                {
                    WriteDirectShowRgbaLocked(GetStandbyRgbaBottomUp(), true);
                    _lastDsStandbyPushUtc = DateTime.UtcNow;
                }
                else
                {
                    CloseDirectShowHandlesLocked();
                }
            }
        }

        public void EnqueueJpeg(string b64)
        {
            if (string.IsNullOrEmpty(b64)) return;
            bool startWorker = false;
            lock (_queueLock)
            {
                _pendingJpegB64 = b64;
                if (!_workerRunning)
                {
                    _workerRunning = true;
                    startWorker = true;
                }
            }
            if (startWorker)
            {
                ThreadPool.QueueUserWorkItem(ProcessLoop);
            }
        }

        private void ProcessLoop(object state)
        {
            while (true)
            {
                string next = null;
                lock (_queueLock)
                {
                    next = _pendingJpegB64;
                    _pendingJpegB64 = null;
                    if (next == null)
                    {
                        _workerRunning = false;
                        return;
                    }
                }
                try { PushJpegNow(next); } catch { }
            }
        }

        private void EnsureScaleTables(int srcW, int srcH)
        {
            if (_nv12Scratch == null) _nv12Scratch = new byte[NV12_SIZE];
            if (_lastSrcW == srcW && _lastSrcH == srcH && _xOffMap != null && _yIdxMap != null) return;

            _lastSrcW = srcW;
            _lastSrcH = srcH;

            double scale = Math.Min((double)CAM_W / Math.Max(1, srcW), (double)CAM_H / Math.Max(1, srcH));
            int dw = ((int)Math.Round(srcW * scale)) & ~1;
            int dh = ((int)Math.Round(srcH * scale)) & ~1;
            if (dw < 2) dw = 2; if (dw > CAM_W) dw = CAM_W;
            if (dh < 2) dh = 2; if (dh > CAM_H) dh = CAM_H;
            int dx = ((CAM_W - dw) >> 1) & ~1;
            int dy = ((CAM_H - dh) >> 1) & ~1;

            _fitDx = dx; _fitDy = dy; _fitDw = dw; _fitDh = dh;

            // Fill entire NV12 & RGBA buffers with pure black once whenever aspect ratio changes
            int yPlane = CAM_W * CAM_H;
            for (int i = 0; i < yPlane; i++) _nv12Scratch[i] = 16;
            for (int i = yPlane; i < NV12_SIZE; i++) _nv12Scratch[i] = 128;
            if (_rgbaScratch != null)
            {
                Array.Clear(_rgbaScratch, 0, RGBA_SIZE);
                for (int i = 3; i < RGBA_SIZE; i += 4) _rgbaScratch[i] = 255;
            }

            _xOffMap = new int[dw];
            for (int x = 0; x < dw; x++)
            {
                int sx = (int)((long)x * srcW / dw);
                if (sx >= srcW) sx = srcW - 1;
                _xOffMap[x] = sx * 3; // 24bpp BGR byte offset
            }
            _yIdxMap = new int[dh];
            for (int y = 0; y < dh; y++)
            {
                int sy = (int)((long)y * srcH / dh);
                if (sy >= srcH) sy = srcH - 1;
                _yIdxMap[y] = sy;
            }
        }

        private unsafe void ConvertRaw24ToNv12Parallel(Bitmap raw)
        {
            int srcW = raw.Width, srcH = raw.Height;
            EnsureScaleTables(srcW, srcH);

            var rect = new Rectangle(0, 0, srcW, srcH);
            var bd = raw.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                IntPtr scan0Ptr = bd.Scan0;
                int srcStride = bd.Stride;
                int dx = _fitDx, dy = _fitDy, dw = _fitDw, dh = _fitDh;
                int[] xMap = _xOffMap;
                int[] yMap = _yIdxMap;
                int uvBase = CAM_W * CAM_H;

                fixed (byte* pDstFixed = _nv12Scratch)
                {
                    IntPtr dstBasePtr = new IntPtr(pDstFixed);
                    Parallel.For(0, dh >> 1, delegate(int ry)
                    {
                        byte* scan0 = (byte*)scan0Ptr.ToPointer();
                        byte* pDst = (byte*)dstBasePtr.ToPointer();
                        int y0 = dy + (ry << 1);
                        int y1 = y0 + 1;
                        byte* sRow0 = scan0 + (long)yMap[ry << 1] * srcStride;
                        byte* sRow1 = scan0 + (long)yMap[(ry << 1) + 1] * srcStride;
                        byte* yOut0 = pDst + y0 * CAM_W + dx;
                        byte* yOut1 = pDst + y1 * CAM_W + dx;
                        byte* uvOut = pDst + uvBase + (y0 >> 1) * CAM_W + dx;

                        for (int x = 0; x < dw; x += 2)
                        {
                            int ox0 = xMap[x];
                            int ox1 = xMap[x + 1];

                            int b00 = sRow0[ox0],     g00 = sRow0[ox0 + 1], r00 = sRow0[ox0 + 2];
                            int b01 = sRow0[ox1],     g01 = sRow0[ox1 + 1], r01 = sRow0[ox1 + 2];
                            int b10 = sRow1[ox0],     g10 = sRow1[ox0 + 1], r10 = sRow1[ox0 + 2];
                            int b11 = sRow1[ox1],     g11 = sRow1[ox1 + 1], r11 = sRow1[ox1 + 2];

                            yOut0[x]     = (byte)(((47 * r00 + 157 * g00 + 16 * b00 + 128) >> 8) + 16);
                            yOut0[x + 1] = (byte)(((47 * r01 + 157 * g01 + 16 * b01 + 128) >> 8) + 16);
                            yOut1[x]     = (byte)(((47 * r10 + 157 * g10 + 16 * b10 + 128) >> 8) + 16);
                            yOut1[x + 1] = (byte)(((47 * r11 + 157 * g11 + 16 * b11 + 128) >> 8) + 16);

                            int rA = (r00 + r01 + r10 + r11 + 2) >> 2;
                            int gA = (g00 + g01 + g10 + g11 + 2) >> 2;
                            int bA = (b00 + b01 + b10 + b11 + 2) >> 2;

                            int u = ((-26 * rA - 86 * gA + 112 * bA + 128) >> 8) + 128;
                            int v = ((112 * rA - 102 * gA - 10 * bA + 128) >> 8) + 128;
                            if (u < 16) u = 16; else if (u > 240) u = 240;
                            if (v < 16) v = 16; else if (v > 240) v = 240;

                            uvOut[x]     = (byte)u;
                            uvOut[x + 1] = (byte)v;
                        }
                    });
                }
            }
            finally
            {
                raw.UnlockBits(bd);
            }
        }

        private void PushJpegNow(string b64)
        {
            _lastLiveFrameUtc = DateTime.UtcNow;
            // Fast check: don't waste CPU decoding JPEG if neither Windows 11 MF nor Windows 10 DirectShow has an active consumer!
            bool hasMf = false, hasDs = false;
            lock (_memLock)
            {
                hasMf = OpenHandlesLocked();
                hasDs = OpenDirectShowHandlesLocked();
            }
            if (!hasMf && !hasDs) return;

            byte[] jpeg = Convert.FromBase64String(b64);
            using (var ms = new MemoryStream(jpeg))
            using (var raw = (Bitmap)Image.FromStream(ms, false, false))
            {
                if (hasMf) ConvertRaw24ToNv12Parallel(raw);
                if (hasDs) ConvertRaw24ToRgbaBottomUpParallel(raw);

                lock (_memLock)
                {
                    bool pushed = false;
                    if (hasMf && WriteNv12Locked(_nv12Scratch, false)) pushed = true;
                    if (hasDs && WriteDirectShowRgbaLocked(_rgbaScratch, false)) pushed = true;
                    if (pushed)
                    {
                        _framesPushed++;
                        _standbyPushed = false;
                        _lastActiveConsumerUtc = DateTime.UtcNow;
                    }
                }
            }
        }

        public void SetTransform(bool mirror, int rotate)
        {
            int r = ((rotate % 360) + 360) % 360;
            if (r != 0 && r != 90 && r != 180 && r != 270) r = 0;
            _camMirror = mirror;
            _camRotate = r;
        }

        private void EnsureRotateTables()
        {
            if (_rot90SrcX != null) return;
            const int portW = 608;
            var r90x = new int[CAM_H];
            var r270x = new int[CAM_H];
            for (int ry = 0; ry < CAM_H; ry++)
            {
                int sx90 = (int)((long)ry * CAM_W / CAM_H);
                if (sx90 >= CAM_W) sx90 = CAM_W - 1;
                r90x[ry] = sx90;
                int sx270 = (int)((long)(CAM_H - 1 - ry) * CAM_W / CAM_H);
                if (sx270 >= CAM_W) sx270 = CAM_W - 1;
                r270x[ry] = sx270;
            }
            var r90y = new int[portW];
            var r270y = new int[portW];
            for (int mx = 0; mx < portW; mx++)
            {
                int sy90 = (int)((long)(portW - 1 - mx) * CAM_H / portW);
                if (sy90 >= CAM_H) sy90 = CAM_H - 1;
                r90y[mx] = sy90;
                int sy270 = (int)((long)mx * CAM_H / portW);
                if (sy270 >= CAM_H) sy270 = CAM_H - 1;
                r270y[mx] = sy270;
            }
            _rot90SrcX = r90x;
            _rot270SrcX = r270x;
            _rot90SrcY = r90y;
            _rot270SrcY = r270y;
        }

        private unsafe byte[] ApplyLiveTransformToNv12(byte[] src, bool mirror, int rot)
        {
            if (!mirror && rot == 0) return src;
            if (_nv12TransformBuf == null) _nv12TransformBuf = new byte[NV12_SIZE];
            const int uvBase = CAM_W * CAM_H;
            const int uvRows = CAM_H >> 1;

            if (rot == 90 || rot == 270)
            {
                EnsureRotateTables();
                if (!_nv12TransformClearedForPortrait)
                {
                    for (int i = 0; i < uvBase; i++) _nv12TransformBuf[i] = 16;
                    for (int i = uvBase; i < NV12_SIZE; i++) _nv12TransformBuf[i] = 128;
                    _nv12TransformClearedForPortrait = true;
                }
                const int portW = 608;
                const int dx = (CAM_W - portW) >> 1; // 656 (even!)
                int[] srcXTab = (rot == 90) ? _rot90SrcX : _rot270SrcX;
                int[] srcYTab = (rot == 90) ? _rot90SrcY : _rot270SrcY;

                fixed (byte* pSrcFixed = src)
                fixed (byte* pDstFixed = _nv12TransformBuf)
                {
                    IntPtr srcPtr = new IntPtr(pSrcFixed);
                    IntPtr dstPtr = new IntPtr(pDstFixed);
                    Parallel.For(0, CAM_H, delegate(int y)
                    {
                        byte* pSrc = (byte*)srcPtr.ToPointer();
                        byte* pDst = (byte*)dstPtr.ToPointer();
                        int sx = srcXTab[y];
                        byte* dRow = pDst + y * CAM_W + dx;
                        if (!mirror)
                        {
                            for (int rx = 0; rx < portW; rx++)
                                dRow[rx] = pSrc[srcYTab[rx] * CAM_W + sx];
                        }
                        else
                        {
                            for (int rx = 0; rx < portW; rx++)
                                dRow[rx] = pSrc[srcYTab[portW - 1 - rx] * CAM_W + sx];
                        }
                    });
                    Parallel.For(0, uvRows, delegate(int uy)
                    {
                        byte* pSrc = (byte*)srcPtr.ToPointer();
                        byte* pDst = (byte*)dstPtr.ToPointer();
                        int sxEven = srcXTab[uy << 1] & ~1;
                        byte* dUv = pDst + uvBase + uy * CAM_W + dx;
                        for (int rx = 0; rx < portW; rx += 2)
                        {
                            int mx = mirror ? (portW - 2 - rx) : rx;
                            int syHalf = srcYTab[mx] >> 1;
                            byte* sPair = pSrc + uvBase + syHalf * CAM_W + sxEven;
                            dUv[rx]     = sPair[0];
                            dUv[rx + 1] = sPair[1];
                        }
                    });
                }
                return _nv12TransformBuf;
            }

            _nv12TransformClearedForPortrait = false;
            bool flipX = (rot == 0 && mirror) || (rot == 180 && !mirror);
            bool flipY = (rot == 180);

            fixed (byte* pSrcFixed = src)
            fixed (byte* pDstFixed = _nv12TransformBuf)
            {
                IntPtr srcPtr = new IntPtr(pSrcFixed);
                IntPtr dstPtr = new IntPtr(pDstFixed);
                Parallel.For(0, CAM_H, delegate(int y)
                {
                    byte* pSrc = (byte*)srcPtr.ToPointer();
                    byte* pDst = (byte*)dstPtr.ToPointer();
                    int sy = flipY ? (CAM_H - 1 - y) : y;
                    byte* sRow = pSrc + sy * CAM_W;
                    byte* dRow = pDst + y * CAM_W;
                    if (flipX)
                    {
                        for (int x = 0; x < CAM_W; x++) dRow[x] = sRow[CAM_W - 1 - x];
                    }
                    else
                    {
                        long* s64 = (long*)sRow;
                        long* d64 = (long*)dRow;
                        int cnt = CAM_W >> 3;
                        for (int i = 0; i < cnt; i++) d64[i] = s64[i];
                    }
                });
                Parallel.For(0, uvRows, delegate(int uy)
                {
                    byte* pSrc = (byte*)srcPtr.ToPointer();
                    byte* pDst = (byte*)dstPtr.ToPointer();
                    int sy = flipY ? (uvRows - 1 - uy) : uy;
                    byte* sUv = pSrc + uvBase + sy * CAM_W;
                    byte* dUv = pDst + uvBase + uy * CAM_W;
                    if (flipX)
                    {
                        for (int x = 0; x < CAM_W; x += 2)
                        {
                            int sx = CAM_W - 2 - x;
                            dUv[x]     = sUv[sx];
                            dUv[x + 1] = sUv[sx + 1];
                        }
                    }
                    else
                    {
                        long* s64 = (long*)sUv;
                        long* d64 = (long*)dUv;
                        int cnt = CAM_W >> 3;
                        for (int i = 0; i < cnt; i++) d64[i] = s64[i];
                    }
                });
            }
            return _nv12TransformBuf;
        }

        private void StartNv12PipeServer()
        {
            if (_pipeRunning) return;
            _pipeRunning = true;
            _pipeThread = new Thread(Nv12PipeLoop);
            _pipeThread.IsBackground = true;
            _pipeThread.Start();
        }

        private void Nv12PipeLoop()
        {
            byte[] frameBuf = new byte[NV12_SIZE];
            while (_pipeRunning)
            {
                NamedPipeServerStream pipe = null;
                try
                {
                    // Restrict NV12 virtual camera pipe ACL strictly to the current Windows user!
                    PipeSecurity pipeSec = null;
                    try
                    {
                        var me = WindowsIdentity.GetCurrent();
                        if (me != null && me.User != null)
                        {
                            pipeSec = new PipeSecurity();
                            pipeSec.AddAccessRule(new PipeAccessRule(me.User, PipeAccessRights.FullControl, AccessControlType.Allow));
                        }
                    }
                    catch { pipeSec = null; }
                    pipe = pipeSec != null
                        ? new NamedPipeServerStream(
                            "NexusHub_VCamNV12",
                            PipeDirection.InOut,
                            1,
                            PipeTransmissionMode.Byte,
                            PipeOptions.Asynchronous,
                            NV12_SIZE,
                            4096,
                            pipeSec
                        )
                        : new NamedPipeServerStream(
                            "NexusHub_VCamNV12",
                            PipeDirection.InOut,
                            1,
                            PipeTransmissionMode.Byte,
                            PipeOptions.Asynchronous,
                            NV12_SIZE,
                            4096
                        );
                    _activePipe = pipe;
                    pipe.WaitForConnection();
                    while (_pipeRunning && pipe.IsConnected)
                    {
                        int off = 0;
                        while (off < NV12_SIZE && _pipeRunning)
                        {
                            int n = pipe.Read(frameBuf, off, NV12_SIZE - off);
                            if (n <= 0) { off = -1; break; }
                            off += n;
                        }
                        if (off != NV12_SIZE) break;
                        _lastLiveFrameUtc = DateTime.UtcNow;
                        bool hasMf = false, hasDs = false;
                        lock (_memLock)
                        {
                            hasMf = OpenHandlesLocked();
                            hasDs = OpenDirectShowHandlesLocked();
                        }
                        if (!hasMf && !hasDs) continue;
                        byte[] outNv12 = ApplyLiveTransformToNv12(frameBuf, _camMirror, _camRotate);
                        if (hasDs)
                        {
                            ConvertNv12ToRgbaBottomUpParallel(outNv12);
                        }
                        lock (_memLock)
                        {
                            bool pushed = false;
                            if (hasMf && WriteNv12Locked(outNv12, false)) pushed = true;
                            if (hasDs && WriteDirectShowRgbaLocked(_rgbaScratch, false)) pushed = true;
                            if (pushed)
                            {
                                _framesPushed++;
                                _standbyPushed = false;
                                _lastActiveConsumerUtc = DateTime.UtcNow;
                            }
                        }
                    }
                }
                catch { Thread.Sleep(150); }
                finally
                {
                    _activePipe = null;
                    if (pipe != null) { try { pipe.Dispose(); } catch { } }
                }
            }
        }

        public void Dispose()
        {
            _pipeRunning = false;
            try { if (_activePipe != null) _activePipe.Dispose(); } catch { }
            lock (_memLock)
            {
                CloseHandlesLocked();
                CloseDirectShowHandlesLocked();
                if (_dsWantHandle != IntPtr.Zero) { Native.CloseHandle(_dsWantHandle); _dsWantHandle = IntPtr.Zero; }
            }
            if (_sessionVcam != IntPtr.Zero)
            {
                try { CallVTableNoArg(_sessionVcam, 37); CallVTableNoArg(_sessionVcam, 43); Marshal.Release(_sessionVcam); } catch { }
                _sessionVcam = IntPtr.Zero;
            }
            if (_mfStarted) { try { Native.MFShutdown(); } catch { } _mfStarted = false; }
        }
    }

    // ==================== LIVE AI PERMISSION & QUESTION UIA CONTROLLER ====================
    internal static class AiPromptController
    {
        private sealed class UiBtnInfo
        {
            public AutomationElement El;
            public string Name;
            public string AutoId;
            public string Role; // "approve" | "reject" | "other"
            public ControlType CtrlType;
            public System.Windows.Rect Bounds;
        }

        private static readonly HashSet<string> ApproveExact = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "run", "run command", "run tool", "run once", "run always",
            "accept", "accept all", "accept changes", "accept edit", "accept command",
            "allow", "allow once", "allow always", "always allow", "allow for this chat",
            "allow for this session", "allow this tool", "allow tool", "allow command",
            "approve", "approve once", "approve all", "proceed", "confirm",
            "yes", "yes, allow", "yes, run", "continue", "apply", "apply changes"
        };

        private static readonly HashSet<string> RejectExact = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "reject", "reject all", "reject changes", "deny", "decline",
            "cancel", "dismiss", "skip", "no", "block", "don't allow",
            "do not allow", "refuse", "discard", "abort"
        };

        private static readonly HashSet<string> SubmitExact = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "submit", "send", "continue", "confirm", "next", "done", "answer", "apply"
        };

        private static readonly string[] ChromeNoiseSubstrings = new string[]
        {
            "run and debug", "run without debugging", "run task", "run code", "run python",
            "run file", "run test", "run all tests", "debug test",
            "accept incoming", "accept current", "accept both", "accept combination",
            "compare changes", "source control", "extensions", "problems", "output",
            "cookie", "cookies", "privacy", "subscribe", "upgrade", "sign in", "log in",
            "close editor", "cancel search", "minimize", "maximize", "restore",
            "new tab", "reload", "back", "forward", "settings", "notifications",
            "manage", "accounts", "toggle primary", "toggle secondary", "toggle panel"
        };

        private static bool IsChromeNoise(string name)
        {
            if (string.IsNullOrWhiteSpace(name)) return true;
            string low = name.Trim().ToLowerInvariant();
            if (low.Length > 72) return true;
            foreach (string noise in ChromeNoiseSubstrings)
            {
                if (low.Contains(noise)) return true;
            }
            return false;
        }

        private static string CleanLabel(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim();
            // Strip trailing keyboard shortcut hints like "Accept (Ctrl+Enter)" or "Run ↵"
            int paren = s.IndexOf(" (Ctrl", StringComparison.OrdinalIgnoreCase);
            if (paren < 0) paren = s.IndexOf(" (Alt", StringComparison.OrdinalIgnoreCase);
            if (paren < 0) paren = s.IndexOf(" (Cmd", StringComparison.OrdinalIgnoreCase);
            if (paren < 0) paren = s.IndexOf(" (Esc", StringComparison.OrdinalIgnoreCase);
            if (paren > 0) s = s.Substring(0, paren).Trim();
            s = s.TrimEnd('\u21B5', '\u23CE', ' ');
            return s;
        }

        private static string ClassifyRole(string rawName)
        {
            if (IsChromeNoise(rawName)) return "ignore";
            string clean = CleanLabel(rawName);
            if (string.IsNullOrEmpty(clean)) return "ignore";
            string low = clean.ToLowerInvariant();

            if (ApproveExact.Contains(low)) return "approve";
            if (RejectExact.Contains(low)) return "reject";

            if (low.Length <= 34)
            {
                if (low.StartsWith("allow ") && !low.Contains("cookie")) return "approve";
                if (low.StartsWith("always allow")) return "approve";
                if (low.StartsWith("approve ")) return "approve";
                if (low.StartsWith("accept ") && !low.Contains("cookie") && !low.Contains("incoming") && !low.Contains("current") && !low.Contains("both")) return "approve";
                if (low.StartsWith("run command") || low.StartsWith("run tool") || low.StartsWith("run in terminal") || low.StartsWith("run script")) return "approve";
                if (low.StartsWith("deny ") || low.StartsWith("reject ") || low.StartsWith("decline ") || low.StartsWith("don't allow") || low.StartsWith("do not allow")) return "reject";
            }
            return "other";
        }

        private static bool IsStopGeneratingButton(string name, string provider, System.Windows.Rect btnBounds, System.Windows.Rect winBounds)
        {
            if (string.IsNullOrWhiteSpace(name)) return false;
            string low = CleanLabel(name).ToLowerInvariant();
            if (low == "stop generating" || low == "stop streaming" || low == "stop response"
                || low == "stop answering" || low == "cancel generation" || low == "stop generation"
                || low == "stop thinking" || low == "stop model" || low == "interrupt"
                || low.StartsWith("stop generating") || low.StartsWith("stop response")
                || low.StartsWith("stop streaming") || low.StartsWith("stop thinking"))
            {
                return true;
            }
            if ((low == "stop" || low == "cancel") && provider != "antigravity")
            {
                // Only count bare "Stop" / "Cancel" if located in the bottom 40% of the chat window (composer area)
                if (winBounds.Height > 200 && btnBounds.Top >= winBounds.Top + (winBounds.Height * 0.60))
                    return true;
            }
            if (provider == "antigravity" && (low == "cancel" || low == "stop")
                && winBounds.Height > 200 && btnBounds.Top >= winBounds.Top + (winBounds.Height * 0.62))
            {
                return true;
            }
            return false;
        }

        private static bool IsIdleComposerSendButton(string name, System.Windows.Rect btnBounds, System.Windows.Rect winBounds)
        {
            if (string.IsNullOrWhiteSpace(name)) return false;
            if (winBounds.Height > 200 && btnBounds.Top < winBounds.Top + (winBounds.Height * 0.55))
                return false;
            string low = CleanLabel(name).ToLowerInvariant();
            return low == "send" || low == "send message" || low == "send prompt" || low == "submit"
                || low == "submit prompt" || low == "ask" || low == "run"
                || low.StartsWith("send message") || low.StartsWith("send prompt");
        }

        private static bool ShareAncestorWithin(AutomationElement a, AutomationElement b, int maxDepth)
        {
            try
            {
                var anc = new List<AutomationElement>();
                var cur = a;
                for (int i = 0; i < maxDepth && cur != null; i++)
                {
                    anc.Add(cur);
                    cur = TreeWalker.ControlViewWalker.GetParent(cur);
                }
                cur = b;
                for (int i = 0; i < maxDepth && cur != null; i++)
                {
                    foreach (var x in anc)
                    {
                        if (Automation.Compare(x, cur)) return true;
                    }
                    cur = TreeWalker.ControlViewWalker.GetParent(cur);
                }
            }
            catch { }
            return false;
        }

        private static string ExtractNearbyContext(AutomationElement anchor, HashSet<string> skipLabels)
        {
            try
            {
                AutomationElement container = anchor;
                for (int i = 0; i < 4 && container != null; i++)
                {
                    var p = TreeWalker.ControlViewWalker.GetParent(container);
                    if (p == null) break;
                    container = p;
                    try
                    {
                        var r = container.Current.BoundingRectangle;
                        if (r.Width > 180 && r.Height > 60 && r.Height < 520) break;
                    }
                    catch { }
                }
                if (container == null) return "";

                var parts = new List<string>();
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var q = new Queue<AutomationElement>();
                q.Enqueue(container);
                int visited = 0;
                int totalChars = 0;
                while (q.Count > 0 && visited < 48 && totalChars < 240)
                {
                    var cur = q.Dequeue();
                    visited++;
                    try
                    {
                        var ct = cur.Current.ControlType;
                        if (ct == ControlType.Text || ct == ControlType.Document || ct == ControlType.ListItem)
                        {
                            string txt = (cur.Current.Name ?? "").Trim();
                            if (txt.Length >= 3 && txt.Length <= 220 && !skipLabels.Contains(txt) && seen.Add(txt))
                            {
                                parts.Add(txt);
                                totalChars += txt.Length + 2;
                            }
                        }
                        var child = TreeWalker.ControlViewWalker.GetFirstChild(cur);
                        int cCount = 0;
                        while (child != null && cCount < 16)
                        {
                            q.Enqueue(child);
                            child = TreeWalker.ControlViewWalker.GetNextSibling(child);
                            cCount++;
                        }
                    }
                    catch { }
                }
                string joined = string.Join(" — ", parts);
                if (joined.Length > 260) joined = joined.Substring(0, 260) + "…";
                return joined;
            }
            catch { return ""; }
        }

        private static Dictionary<string, object> ScanSingleWindow(string provider, IntPtr hwnd)
        {
            var result = new Dictionary<string, object> {
                { "visible", false },
                { "generating", false },
                { "confirmedIdle", false },
                { "prompt", null },
                { "radioCount", 0 }
            };
            if (hwnd == IntPtr.Zero || !Native.IsWindowVisible(hwnd) || Native.IsIconic(hwnd))
                return result;
            // NEVER scan a browser window whose currently active tab is a different site (e.g. Airtm / Outlier)!
            if (!TelemetryReader.IsBrowserHwndAllowedForProvider(hwnd, provider))
                return result;

            try
            {
                var root = AutomationElement.FromHandle(hwnd);
                if (root == null) return result;
                System.Windows.Rect winRect = System.Windows.Rect.Empty;
                try { winRect = root.Current.BoundingRectangle; } catch { }
                result["visible"] = true;

                var sw = Stopwatch.StartNew();
                var buttons = new List<UiBtnInfo>();
                int radioCount = 0;
                bool generating = false;
                bool sawIdleSendBtn = false;
                bool sawComposerInput = false;

                // Fast native UIA Button query FIRST — reaches the bottom composer Stop/Send button IMMEDIATELY
                // even in huge 2,000-node Claude/ChatGPT/Gemini chats where shallow BFS would truncate early!
                bool usedFastBtnQuery = false;
                try
                {
                    var btnCond = new OrCondition(
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton)
                    );
                    var foundBtns = root.FindAll(TreeScope.Descendants, btnCond);
                    if (foundBtns != null)
                    {
                        usedFastBtnQuery = true;
                        int maxScan = Math.Min(foundBtns.Count, 260);
                        // Scan from the END backwards too so bottom composer Stop/Send buttons are ALWAYS seen even if >260 buttons exist!
                        var indices = new List<int>(maxScan);
                        int tailCount = Math.Min(foundBtns.Count, 140);
                        for (int idx = foundBtns.Count - 1; idx >= foundBtns.Count - tailCount; idx--) indices.Add(idx);
                        int headCount = Math.Min(foundBtns.Count - tailCount, 120);
                        for (int idx = 0; idx < headCount; idx++) indices.Add(idx);

                        foreach (int idx in indices)
                        {
                            if (sw.ElapsedMilliseconds >= 220) break;
                            var cur = foundBtns[idx];
                            try
                            {
                                if (cur.Current.IsOffscreen) continue;
                                var ct = cur.Current.ControlType;
                                string name = (cur.Current.Name ?? "").Trim();
                                if (string.IsNullOrEmpty(name)) continue;
                                var rect = cur.Current.BoundingRectangle;
                                if (rect.IsEmpty || rect.Width < 12 || rect.Height < 12) continue;

                                if (ct == ControlType.RadioButton && cur.Current.IsEnabled) radioCount++;
                                if (!generating && IsStopGeneratingButton(name, provider, rect, winRect))
                                    generating = true;
                                if (!sawIdleSendBtn && IsIdleComposerSendButton(name, rect, winRect))
                                    sawIdleSendBtn = true;

                                if (cur.Current.IsEnabled)
                                {
                                    string role = ClassifyRole(name);
                                    if (role == "approve" || role == "reject")
                                    {
                                        string autoId = "";
                                        try { autoId = cur.Current.AutomationId ?? ""; } catch { }
                                        buttons.Add(new UiBtnInfo {
                                            El = cur,
                                            Name = CleanLabel(name),
                                            AutoId = autoId,
                                            Role = role,
                                            CtrlType = ct,
                                            Bounds = rect
                                        });
                                    }
                                }
                            }
                            catch { }
                        }
                    }
                }
                catch { }

                // Fallback bounded BFS if FindAll failed on an unusual window
                if (!usedFastBtnQuery)
                {
                    var queue = new Queue<AutomationElement>();
                    queue.Enqueue(root);
                    int visited = 0;
                    while (queue.Count > 0 && visited < 650 && sw.ElapsedMilliseconds < 210)
                    {
                        var cur = queue.Dequeue();
                        visited++;
                        try
                        {
                            if (cur.Current.IsOffscreen) continue;
                            var ct = cur.Current.ControlType;
                            if (ct == ControlType.Edit && !sawComposerInput)
                            {
                                var er = cur.Current.BoundingRectangle;
                                if (!er.IsEmpty && winRect.Height > 200 && er.Top >= winRect.Top + (winRect.Height * 0.55))
                                    sawComposerInput = true;
                                continue;
                            }
                            if (ct == ControlType.Button || ct == ControlType.RadioButton || ct == ControlType.MenuItem)
                            {
                                string name = (cur.Current.Name ?? "").Trim();
                                if (!string.IsNullOrEmpty(name))
                                {
                                    var rect = cur.Current.BoundingRectangle;
                                    if (!rect.IsEmpty && rect.Width >= 12 && rect.Height >= 12)
                                    {
                                        if (ct == ControlType.RadioButton && cur.Current.IsEnabled) radioCount++;
                                        if (!generating && IsStopGeneratingButton(name, provider, rect, winRect))
                                            generating = true;
                                        if (!sawIdleSendBtn && IsIdleComposerSendButton(name, rect, winRect))
                                            sawIdleSendBtn = true;

                                        if (cur.Current.IsEnabled)
                                        {
                                            string role = ClassifyRole(name);
                                            if (role == "approve" || role == "reject")
                                            {
                                                string autoId = "";
                                                try { autoId = cur.Current.AutomationId ?? ""; } catch { }
                                                buttons.Add(new UiBtnInfo {
                                                    El = cur,
                                                    Name = CleanLabel(name),
                                                    AutoId = autoId,
                                                    Role = role,
                                                    CtrlType = ct,
                                                    Bounds = rect
                                                });
                                            }
                                        }
                                    }
                                }
                                continue;
                            }

                            var child = TreeWalker.ControlViewWalker.GetFirstChild(cur);
                            int siblings = 0;
                            while (child != null && siblings < 56)
                            {
                                queue.Enqueue(child);
                                child = TreeWalker.ControlViewWalker.GetNextSibling(child);
                                siblings++;
                            }
                        }
                        catch { }
                    }
                }

                result["generating"] = generating;
                // Only confirm the AI is truly idle when NO Stop button is visible AND we positively observed the composer Send/Input area!
                result["confirmedIdle"] = !generating && (sawIdleSendBtn || sawComposerInput);
                result["radioCount"] = radioCount;

                // Pair-Rule: require a real Approve + Reject button pair in close proximity to eliminate false positives!
                UiBtnInfo bestApprove = null;
                UiBtnInfo bestReject = null;
                double bestDist = double.MaxValue;

                for (int i = 0; i < buttons.Count; i++)
                {
                    if (buttons[i].Role != "approve") continue;
                    for (int j = 0; j < buttons.Count; j++)
                    {
                        if (buttons[j].Role != "reject") continue;
                        double dy = Math.Abs(buttons[i].Bounds.Top - buttons[j].Bounds.Top);
                        double dx = Math.Abs(buttons[i].Bounds.Left - buttons[j].Bounds.Left);
                        if (dy <= 140 && dx <= 580)
                        {
                            double dist = dx + (dy * 3.0);
                            if (dist < bestDist && (dy <= 64 || ShareAncestorWithin(buttons[i].El, buttons[j].El, 6)))
                            {
                                bestDist = dist;
                                bestApprove = buttons[i];
                                bestReject = buttons[j];
                            }
                        }
                    }
                }

                if (bestApprove != null && bestReject != null)
                {
                    double midY = (bestApprove.Bounds.Top + bestReject.Bounds.Top) / 2.0;
                    double minX = Math.Min(bestApprove.Bounds.Left, bestReject.Bounds.Left) - 260;
                    double maxX = Math.Max(bestApprove.Bounds.Right, bestReject.Bounds.Right) + 260;

                    var cluster = new List<UiBtnInfo>();
                    var seenLabels = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (var b in buttons)
                    {
                        if (Math.Abs(b.Bounds.Top - midY) <= 105 && b.Bounds.Left >= minX && b.Bounds.Right <= maxX)
                        {
                            if (seenLabels.Add(b.Name)) cluster.Add(b);
                        }
                    }

                    // Sort approve buttons first, then reject buttons
                    cluster.Sort((a, b) =>
                    {
                        int ra = a.Role == "approve" ? 0 : 1;
                        int rb = b.Role == "approve" ? 0 : 1;
                        if (ra != rb) return ra.CompareTo(rb);
                        return a.Bounds.Left.CompareTo(b.Bounds.Left);
                    });

                    string ctx = ExtractNearbyContext(bestApprove.El, seenLabels);
                    string ctxLow = (ctx ?? "").ToLowerInvariant();
                    if (!ctxLow.Contains("cookie") && !ctxLow.Contains("gdpr") && !ctxLow.Contains("privacy policy"))
                    {
                        var outBtns = new List<Dictionary<string, object>>();
                        for (int k = 0; k < Math.Min(5, cluster.Count); k++)
                        {
                            outBtns.Add(new Dictionary<string, object> {
                                { "label", cluster[k].Name },
                                { "role", cluster[k].Role },
                                { "automationId", cluster[k].AutoId }
                            });
                        }
                        result["prompt"] = new Dictionary<string, object> {
                            { "contextText", ctx },
                            { "buttons", outBtns }
                        };
                    }
                }
            }
            catch { }

            return result;
        }

        // Single reusable MTA worker thread for UIA prompt scans (eliminates 1,500 OS thread spawns & handle leaks per hour!)
        private static readonly object _scanWorkerLock = new object();
        private static Thread _scanWorkerThread = null;
        private static readonly AutoResetEvent _scanReqEv = new AutoResetEvent(false);
        private static readonly AutoResetEvent _scanDoneEv = new AutoResetEvent(false);
        private static Dictionary<string, IntPtr> _scanPendingHwnds = null;
        private static Dictionary<string, object> _scanLastResult = new Dictionary<string, object>();
        private static int _scanBusy = 0;

        private static void EnsureScanWorker()
        {
            if (_scanWorkerThread != null && _scanWorkerThread.IsAlive) return;
            _scanWorkerThread = new Thread(() =>
            {
                while (true)
                {
                    _scanReqEv.WaitOne();
                    var hwnds = _scanPendingHwnds;
                    var outDict = new Dictionary<string, object>();
                    try
                    {
                        if (hwnds != null)
                        {
                            foreach (var kv in hwnds)
                            {
                                if (kv.Value == IntPtr.Zero) continue;
                                outDict[kv.Key] = ScanSingleWindow(kv.Key, kv.Value);
                            }
                        }
                    }
                    catch { }
                    _scanLastResult = outDict;
                    Interlocked.Exchange(ref _scanBusy, 0);
                    _scanDoneEv.Set();
                }
            });
            _scanWorkerThread.IsBackground = true;
            _scanWorkerThread.SetApartmentState(ApartmentState.MTA);
            _scanWorkerThread.Start();
        }

        public static Dictionary<string, object> ScanPrompts()
        {
            var hwnds = TelemetryReader.GetAiHwndsSnapshot(false);
            bool anyVisible = false;
            foreach (var kv in hwnds)
            {
                if (kv.Value != IntPtr.Zero && Native.IsWindowVisible(kv.Value) && !Native.IsIconic(kv.Value))
                {
                    anyVisible = true;
                    break;
                }
            }
            if (!anyVisible) return new Dictionary<string, object>();

            lock (_scanWorkerLock)
            {
                EnsureScanWorker();
                if (Interlocked.CompareExchange(ref _scanBusy, 1, 0) != 0)
                {
                    return new Dictionary<string, object>();
                }
                _scanPendingHwnds = hwnds;
                _scanDoneEv.Reset();
                _scanReqEv.Set();
                if (_scanDoneEv.WaitOne(750))
                {
                    return _scanLastResult ?? new Dictionary<string, object>();
                }
                return new Dictionary<string, object>();
            }
        }

        private static string NormalizeOptionMatch(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            string t = s.Trim().ToLowerInvariant();
            if (t.StartsWith("(recommended)")) t = t.Substring(13).Trim();
            // Strip leading "1. " / "2) "
            int i = 0;
            while (i < t.Length && char.IsDigit(t[i])) i++;
            if (i > 0 && i < t.Length && (t[i] == '.' || t[i] == ')' || t[i] == ':'))
                t = t.Substring(i + 1).Trim();
            return t;
        }

        private static IntPtr FindRenderWidgetHwnd(IntPtr rootHwnd)
        {
            if (rootHwnd == IntPtr.Zero) return IntPtr.Zero;
            try
            {
                IntPtr child = Native.FindWindowExW(rootHwnd, IntPtr.Zero, "Chrome_RenderWidgetHostHWND", null);
                if (child != IntPtr.Zero) return child;
                // Some Electron/WebView2 hosts nest one Intermediate D3D/Chrome widget layer
                IntPtr mid = Native.FindWindowExW(rootHwnd, IntPtr.Zero, null, null);
                int guard = 0;
                while (mid != IntPtr.Zero && guard < 12)
                {
                    IntPtr deep = Native.FindWindowExW(mid, IntPtr.Zero, "Chrome_RenderWidgetHostHWND", null);
                    if (deep != IntPtr.Zero) return deep;
                    mid = Native.FindWindowExW(rootHwnd, mid, null, null);
                    guard++;
                }
            }
            catch { }
            return rootHwnd;
        }

        private static IntPtr MakeLParam(int x, int y)
        {
            return new IntPtr(((y & 0xFFFF) << 16) | (x & 0xFFFF));
        }

        private static bool PostSilentClickAtScreenPoint(IntPtr rootHwnd, int screenX, int screenY)
        {
            try
            {
                IntPtr target = FindRenderWidgetHwnd(rootHwnd);
                if (target == IntPtr.Zero) target = rootHwnd;
                Native.POINT pt = new Native.POINT { x = screenX, y = screenY };
                if (!Native.ScreenToClient(target, ref pt)) return false;
                if (pt.x < 0 || pt.y < 0)
                {
                    // Fallback to root window client coords if render child offset didn't match
                    target = rootHwnd;
                    pt = new Native.POINT { x = screenX, y = screenY };
                    if (!Native.ScreenToClient(target, ref pt)) return false;
                }
                IntPtr lp = MakeLParam(pt.x, pt.y);
                Native.PostMessageW(target, Native.WM_MOUSEMOVE, IntPtr.Zero, lp);
                Thread.Sleep(12);
                Native.PostMessageW(target, Native.WM_LBUTTONDOWN, new IntPtr(Native.MK_LBUTTON), lp);
                Thread.Sleep(28);
                Native.PostMessageW(target, Native.WM_LBUTTONUP, IntPtr.Zero, lp);
                return true;
            }
            catch { return false; }
        }

        private static void PostSilentText(IntPtr rootHwnd, string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            IntPtr target = FindRenderWidgetHwnd(rootHwnd);
            if (target == IntPtr.Zero) target = rootHwnd;
            foreach (char ch in text)
            {
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    Native.PostMessageW(target, Native.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(0x001C0001));
                    Native.PostMessageW(target, Native.WM_KEYUP, new IntPtr(0x0D), unchecked((IntPtr)0xC01C0001));
                }
                else
                {
                    Native.PostMessageW(target, Native.WM_CHAR, new IntPtr((int)ch), new IntPtr(1));
                }
                Thread.Sleep(3);
            }
        }

        private static void PostSilentEnter(IntPtr rootHwnd)
        {
            IntPtr target = FindRenderWidgetHwnd(rootHwnd);
            if (target == IntPtr.Zero) target = rootHwnd;
            Native.PostMessageW(target, Native.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(0x001C0001));
            Thread.Sleep(18);
            Native.PostMessageW(target, Native.WM_KEYUP, new IntPtr(0x0D), unchecked((IntPtr)0xC01C0001));
        }

        /// <summary>
        /// Activates an element 100% silently in the background WITHOUT stealing window focus
        /// or moving the physical mouse cursor (safe while playing fullscreen games!).
        /// Walks up to 3 UIA parents so clicking a Text child inside a React Button invokes its parent Button!
        /// </summary>
        private static bool TryInvokeSilent(AutomationElement el, IntPtr rootHwnd, out string method)
        {
            method = "";
            if (el == null) return false;

            AutomationElement cur = el;
            for (int depth = 0; depth < 4 && cur != null; depth++)
            {
                try
                {
                    object pat;
                    if (cur.TryGetCurrentPattern(InvokePattern.Pattern, out pat) && pat != null)
                    {
                        ((InvokePattern)pat).Invoke();
                        method = depth == 0 ? "uia_invoke_bg" : "uia_parent_invoke_bg";
                        return true;
                    }
                    if (cur.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat) && pat != null)
                    {
                        ((SelectionItemPattern)pat).Select();
                        method = depth == 0 ? "uia_select_bg" : "uia_parent_select_bg";
                        return true;
                    }
                    if (cur.TryGetCurrentPattern(TogglePattern.Pattern, out pat) && pat != null)
                    {
                        ((TogglePattern)pat).Toggle();
                        method = depth == 0 ? "uia_toggle_bg" : "uia_parent_toggle_bg";
                        return true;
                    }
                }
                catch { }
                try { cur = TreeWalker.ControlViewWalker.GetParent(cur); } catch { break; }
            }

            // Fallback: zero-focus-steal PostMessage click directly to the background window's client point!
            try
            {
                var r = el.Current.BoundingRectangle;
                if (!r.IsEmpty && r.Width > 2 && r.Height > 2)
                {
                    int cx = (int)Math.Round(r.Left + r.Width / 2.0);
                    int cy = (int)Math.Round(r.Top + r.Height / 2.0);
                    if (PostSilentClickAtScreenPoint(rootHwnd, cx, cy))
                    {
                        method = "bg_post_click";
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private static List<AutomationElement> CollectElements(AutomationElement root, int maxNodes, int maxMs)
        {
            var list = new List<AutomationElement>();
            var sw = Stopwatch.StartNew();
            var q = new Queue<AutomationElement>();
            q.Enqueue(root);
            while (q.Count > 0 && list.Count < maxNodes && sw.ElapsedMilliseconds < maxMs)
            {
                var cur = q.Dequeue();
                list.Add(cur);
                try
                {
                    var child = TreeWalker.ControlViewWalker.GetFirstChild(cur);
                    int sib = 0;
                    while (child != null && sib < 60)
                    {
                        q.Enqueue(child);
                        child = TreeWalker.ControlViewWalker.GetNextSibling(child);
                        sib++;
                    }
                }
                catch { }
            }
            return list;
        }

        private static AutomationElement FindBestButtonByLabel(AutomationElement root, string wantedLabel)
        {
            string wanted = CleanLabel(wantedLabel).ToLowerInvariant();
            if (string.IsNullOrEmpty(wanted)) return null;
            AutomationElement best = null;
            int bestScore = 0;
            foreach (var el in CollectElements(root, 650, 500))
            {
                try
                {
                    if (el.Current.IsOffscreen || !el.Current.IsEnabled) continue;
                    var ct = el.Current.ControlType;
                    if (ct != ControlType.Button && ct != ControlType.MenuItem && ct != ControlType.ListItem) continue;
                    string raw = (el.Current.Name ?? "").Trim();
                    string clean = CleanLabel(raw).ToLowerInvariant();
                    if (string.IsNullOrEmpty(clean)) continue;
                    int score = 0;
                    if (clean == wanted) score = 100;
                    else if (clean.StartsWith(wanted)) score = 85;
                    else if (wanted.StartsWith(clean) && clean.Length >= 3) score = 75;
                    else if (clean.Contains(wanted) && wanted.Length >= 4) score = 65;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        best = el;
                        if (score == 100) break;
                    }
                }
                catch { }
            }
            return best;
        }

        private static AutomationElement FindBestOptionElement(AutomationElement root, string optionText)
        {
            string target = NormalizeOptionMatch(optionText);
            if (string.IsNullOrEmpty(target)) return null;
            string prefix = target.Length > 28 ? target.Substring(0, 28) : target;

            AutomationElement best = null;
            int bestScore = 0;
            foreach (var el in CollectElements(root, 750, 600))
            {
                try
                {
                    if (el.Current.IsOffscreen) continue;
                    var ct = el.Current.ControlType;
                    if (ct != ControlType.Button && ct != ControlType.RadioButton && ct != ControlType.CheckBox
                        && ct != ControlType.ListItem && ct != ControlType.Text) continue;
                    string raw = (el.Current.Name ?? "").Trim();
                    if (raw.Length < 2) continue;
                    string norm = NormalizeOptionMatch(raw);
                    int score = 0;
                    if (norm == target) score = 100;
                    else if (norm.StartsWith(prefix) || target.StartsWith(norm) && norm.Length >= 6) score = 88;
                    else if (norm.Contains(prefix) && prefix.Length >= 6) score = 76;
                    else if (target.Contains(norm) && norm.Length >= 10) score = 68;
                    if (score > 0 && (ct == ControlType.RadioButton || ct == ControlType.Button || ct == ControlType.CheckBox))
                        score += 5;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        best = el;
                    }
                }
                catch { }
            }
            return best;
        }

        private static AutomationElement FindBestNextButton(AutomationElement root)
        {
            foreach (var el in CollectElements(root, 500, 350))
            {
                try
                {
                    if (el.Current.IsOffscreen || !el.Current.IsEnabled) continue;
                    if (el.Current.ControlType != ControlType.Button) continue;
                    string clean = CleanLabel(el.Current.Name ?? "").ToLowerInvariant();
                    if (clean == "next" || clean == "next question" || clean == "continue") return el;
                }
                catch { }
            }
            return null;
        }

        private static AutomationElement FindBestSubmitButton(AutomationElement root)
        {
            foreach (var el in CollectElements(root, 500, 350))
            {
                try
                {
                    if (el.Current.IsOffscreen || !el.Current.IsEnabled) continue;
                    if (el.Current.ControlType != ControlType.Button) continue;
                    string clean = CleanLabel(el.Current.Name ?? "").ToLowerInvariant();
                    if (SubmitExact.Contains(clean)) return el;
                }
                catch { }
            }
            return null;
        }

        private static AutomationElement FindChatInputElement(AutomationElement root)
        {
            System.Windows.Rect winRect = System.Windows.Rect.Empty;
            try { winRect = root.Current.BoundingRectangle; } catch { }
            AutomationElement best = null;
            double bestScore = -1;
            foreach (var el in CollectElements(root, 650, 450))
            {
                try
                {
                    if (el.Current.IsOffscreen || !el.Current.IsEnabled) continue;
                    var ct = el.Current.ControlType;
                    if (ct != ControlType.Edit && ct != ControlType.Document) continue;
                    var r = el.Current.BoundingRectangle;
                    if (r.IsEmpty || r.Width < 80 || r.Height < 18) continue;
                    string name = (el.Current.Name ?? "").ToLowerInvariant();
                    double score = (r.Top - winRect.Top) / Math.Max(1.0, winRect.Height) * 50.0;
                    if (ct == ControlType.Edit) score += 25;
                    if (name.Contains("ask") || name.Contains("message") || name.Contains("reply")
                        || name.Contains("prompt") || name.Contains("chat") || name.Contains("other")
                        || name.Contains("type") || name.Contains("input"))
                        score += 40;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        best = el;
                    }
                }
                catch { }
            }
            return best;
        }

        private static void RestoreOriginalForeground(IntPtr prevFgHwnd, IntPtr aiHwnd)
        {
            if (prevFgHwnd == IntPtr.Zero || prevFgHwnd == aiHwnd) return;
            try
            {
                if (!Native.IsWindowVisible(prevFgHwnd)) return;
                if (aiHwnd != IntPtr.Zero && !Native.IsIconic(aiHwnd))
                {
                    Native.SetWindowPos(aiHwnd, prevFgHwnd, 0, 0, 0, 0,
                        Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER);
                }
                IntPtr curFg = Native.GetForegroundWindow();
                if (curFg == prevFgHwnd) return;

                uint curTid = Native.GetCurrentThreadId();
                uint dummy;
                uint fgTid = curFg != IntPtr.Zero ? Native.GetWindowThreadProcessId(curFg, out dummy) : 0;
                uint prevTid = Native.GetWindowThreadProcessId(prevFgHwnd, out dummy);

                bool attFg = (fgTid != 0 && fgTid != curTid) && Native.AttachThreadInput(curTid, fgTid, true);
                bool attPrev = (prevTid != 0 && prevTid != curTid && prevTid != fgTid) && Native.AttachThreadInput(curTid, prevTid, true);
                try
                {
                    Native.BringWindowToTop(prevFgHwnd);
                    Native.SetForegroundWindow(prevFgHwnd);
                }
                finally
                {
                    if (attPrev) Native.AttachThreadInput(curTid, prevTid, false);
                    if (attFg) Native.AttachThreadInput(curTid, fgTid, false);
                }
            }
            catch { }
        }

        public static Dictionary<string, object> ActOnPrompt(string provider, string buttonLabel, string optionText, bool submitAfter, bool isLastQuestion, string customReply, bool focusOnly)
        {
            var res = new Dictionary<string, object> { { "ok", false } };
            string key = (provider ?? "antigravity").Trim().ToLowerInvariant();
            var hwnds = TelemetryReader.GetAiHwndsSnapshot(true);
            IntPtr hwnd = IntPtr.Zero;
            hwnds.TryGetValue(key, out hwnd);
            if (hwnd == IntPtr.Zero || !Native.IsWindowVisible(hwnd))
            {
                res["error"] = "AI window is not currently open on PC";
                return res;
            }

            if (focusOnly)
            {
                try
                {
                    if (Native.IsIconic(hwnd)) Native.ShowWindow(hwnd, Native.SW_RESTORE);
                    Native.SetForegroundWindow(hwnd);
                }
                catch { }
                res["ok"] = true;
                res["method"] = "focus";
                return res;
            }

            // Capture user's active window/game BEFORE interacting so we NEVER leave focus on Antigravity!
            IntPtr prevFgHwnd = Native.GetForegroundWindow();
            bool preserveOtherApp = (prevFgHwnd != IntPtr.Zero && prevFgHwnd != hwnd && Native.IsWindowVisible(prevFgHwnd));

            bool wasMinimized = false;
            bool wokeBehind = false;
            long origExStyle = 0;
            bool appliedNoActivate = false;
            try { wasMinimized = Native.IsIconic(hwnd); } catch { }

            // Layer 1 Shield: temporarily apply WS_EX_NOACTIVATE to the AI window so Chromium's internal
            // click/focus handlers CANNOT steal Windows foreground activation or taskbar focus!
            if (preserveOtherApp)
            {
                try
                {
                    origExStyle = Native.GetWindowLongPtrW(hwnd, Native.GWL_EXSTYLE).ToInt64();
                    if ((origExStyle & Native.WS_EX_NOACTIVATE) == 0)
                    {
                        Native.SetWindowLongPtrW(hwnd, Native.GWL_EXSTYLE, new IntPtr(origExStyle | Native.WS_EX_NOACTIVATE));
                        appliedNoActivate = true;
                    }
                    if (!wasMinimized)
                    {
                        Native.SetWindowPos(hwnd, prevFgHwnd, 0, 0, 0, 0,
                            Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER);
                    }
                }
                catch { }
            }

            Action ensureWokeBehindIfMinimized = () =>
            {
                if (wasMinimized && !wokeBehind)
                {
                    wokeBehind = true;
                    try
                    {
                        Native.ShowWindow(hwnd, Native.SW_SHOWNOACTIVATE);
                        IntPtr insertAfter = preserveOtherApp ? prevFgHwnd : Native.HWND_BOTTOM;
                        Native.SetWindowPos(hwnd, insertAfter, 0, 0, 0, 0,
                            Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW | Native.SWP_NOOWNERZORDER);
                        Thread.Sleep(220);
                    }
                    catch { }
                }
            };

            var done = new ManualResetEventSlim(false);
            var th = new Thread(() =>
            {
                try
                {
                    var root = AutomationElement.FromHandle(hwnd);
                    if (root == null)
                    {
                        res["error"] = "Could not attach to AI window";
                        return;
                    }

                    if (!string.IsNullOrWhiteSpace(customReply))
                    {
                        string reply = customReply.Trim();
                        if (string.Equals(optionText, "__other__", StringComparison.OrdinalIgnoreCase))
                        {
                            var otherEl = FindBestOptionElement(root, "Other");
                            if (otherEl == null && wasMinimized) { ensureWokeBehindIfMinimized(); root = AutomationElement.FromHandle(hwnd); otherEl = FindBestOptionElement(root, "Other"); }
                            string mOther;
                            if (otherEl != null) { TryInvokeSilent(otherEl, hwnd, out mOther); Thread.Sleep(140); }
                        }

                        var editEl = FindChatInputElement(root);
                        if (editEl == null && wasMinimized) { ensureWokeBehindIfMinimized(); root = AutomationElement.FromHandle(hwnd); editEl = FindChatInputElement(root); }

                        bool filledViaValue = false;
                        if (editEl != null)
                        {
                            try
                            {
                                object vpObj;
                                if (editEl.TryGetCurrentPattern(ValuePattern.Pattern, out vpObj) && vpObj != null)
                                {
                                    var vp = (ValuePattern)vpObj;
                                    if (!vp.Current.IsReadOnly)
                                    {
                                        vp.SetValue(reply);
                                        filledViaValue = true;
                                    }
                                }
                            }
                            catch { }

                            if (!filledViaValue)
                            {
                                string mClick;
                                TryInvokeSilent(editEl, hwnd, out mClick);
                                Thread.Sleep(80);
                                PostSilentText(hwnd, reply);
                            }
                        }
                        else
                        {
                            PostSilentText(hwnd, reply);
                        }

                        Thread.Sleep(120);
                        bool sent = false;
                        var actionBtn = isLastQuestion ? FindBestSubmitButton(root) : (FindBestNextButton(root) ?? FindBestSubmitButton(root));
                        if (actionBtn != null)
                        {
                            string mSend;
                            sent = TryInvokeSilent(actionBtn, hwnd, out mSend);
                        }
                        if (!sent)
                        {
                            PostSilentEnter(hwnd);
                        }
                        res["ok"] = true;
                        res["method"] = filledViaValue ? "bg_value_reply" : "bg_post_reply";
                        res["clickedLabel"] = reply;
                        return;
                    }

                    if (!string.IsNullOrWhiteSpace(optionText))
                    {
                        var optEl = FindBestOptionElement(root, optionText);
                        if (optEl == null && wasMinimized)
                        {
                            ensureWokeBehindIfMinimized();
                            root = AutomationElement.FromHandle(hwnd);
                            optEl = FindBestOptionElement(root, optionText);
                        }
                        if (optEl == null)
                        {
                            res["error"] = "Option not found on PC window";
                            return;
                        }
                        string m1;
                        if (!TryInvokeSilent(optEl, hwnd, out m1))
                        {
                            res["error"] = "Could not activate option in background";
                            return;
                        }
                        bool submitted = false;
                        Thread.Sleep(170);
                        if (!isLastQuestion)
                        {
                            // Multi-question step (e.g. Q1 of 2): advance to next question if a Next button is shown
                            var nextBtn = FindBestNextButton(root);
                            if (nextBtn != null)
                            {
                                string mNext;
                                TryInvokeSilent(nextBtn, hwnd, out mNext);
                            }
                        }
                        else if (submitAfter)
                        {
                            var subBtn = FindBestSubmitButton(root);
                            if (subBtn != null)
                            {
                                string m2;
                                submitted = TryInvokeSilent(subBtn, hwnd, out m2);
                            }
                        }
                        res["ok"] = true;
                        res["method"] = m1;
                        res["clickedLabel"] = optionText;
                        res["submitted"] = submitted;
                        return;
                    }

                    if (!string.IsNullOrWhiteSpace(buttonLabel))
                    {
                        var btn = FindBestButtonByLabel(root, buttonLabel);
                        if (btn == null && wasMinimized)
                        {
                            ensureWokeBehindIfMinimized();
                            root = AutomationElement.FromHandle(hwnd);
                            btn = FindBestButtonByLabel(root, buttonLabel);
                        }
                        if (btn == null)
                        {
                            res["error"] = "Prompt button no longer visible on PC window";
                            return;
                        }
                        string m;
                        if (TryInvokeSilent(btn, hwnd, out m))
                        {
                            res["ok"] = true;
                            res["method"] = m;
                            res["clickedLabel"] = CleanLabel(btn.Current.Name ?? buttonLabel);
                            return;
                        }
                        res["error"] = "Could not activate prompt button in background";
                        return;
                    }

                    res["error"] = "No action specified";
                }
                catch (Exception ex)
                {
                    res["error"] = ex.Message;
                }
                finally
                {
                    if (wokeBehind && wasMinimized)
                    {
                        try { Thread.Sleep(90); Native.ShowWindow(hwnd, Native.SW_SHOWMINNOACTIVE); } catch { }
                    }
                    if (appliedNoActivate)
                    {
                        try { Native.SetWindowLongPtrW(hwnd, Native.GWL_EXSTYLE, new IntPtr(origExStyle)); } catch { }
                    }
                    if (preserveOtherApp)
                    {
                        // Layer 2 & 3: immediately restore focus/taskbar selection to the user's original app,
                        // plus a 130ms async guard in case Chromium tries to re-focus after the React update!
                        RestoreOriginalForeground(prevFgHwnd, hwnd);
                        ThreadPool.QueueUserWorkItem(_ =>
                        {
                            try
                            {
                                Thread.Sleep(130);
                                if (Native.GetForegroundWindow() == hwnd)
                                {
                                    RestoreOriginalForeground(prevFgHwnd, hwnd);
                                }
                            }
                            catch { }
                        });
                    }
                    done.Set();
                }
            });
            th.IsBackground = true;
            th.SetApartmentState(ApartmentState.MTA);
            th.Start();
            if (!done.Wait(3800))
            {
                res["error"] = "Timed out interacting with AI window";
            }
            return res;
        }
    }

    // ==================== LIVE DISCORD MUTE/DEAFEN UIA WATCHER & DIRECT TOGGLE ====================
    internal sealed class DiscordStateWatcher
    {
        private readonly Action<Dictionary<string, object>> _emit;
        private volatile bool _running = false;
        private Thread _thread;
        private readonly object _lock = new object();

        private bool _uiaDetected = false;
        private bool _windowVisible = false;
        private bool _windowFocused = false;
        private bool _muted = false;
        private bool _deafened = false;
        private bool _inCall = false;
        private bool _hasRawUia = false;
        private bool _lastRawUiaMute = false;
        private bool _lastRawUiaDeaf = false;

        private IntPtr _lastHwnd = IntPtr.Zero;
        private AutomationElement _muteBtn = null;
        private AutomationElement _deafenBtn = null;
        private AutomationElement _disconnectBtn = null;
        private DateTime _lastScanUtc = DateTime.MinValue;
        private DateTime _lastCallScanUtc = DateTime.MinValue;

        public DiscordStateWatcher(Action<Dictionary<string, object>> emit)
        {
            _emit = emit;
        }

        public void Start()
        {
            if (_running) return;
            _running = true;
            _thread = new Thread(Loop);
            _thread.IsBackground = true;
            _thread.SetApartmentState(ApartmentState.MTA);
            _thread.Start();
        }

        public void Stop()
        {
            _running = false;
        }

        public void ApplyTo(Dictionary<string, object> dc)
        {
            lock (_lock)
            {
                dc["uiaDetected"] = _uiaDetected;
                dc["windowVisible"] = _windowVisible;
                dc["windowFocused"] = _windowFocused;
                dc["muted"] = _muted;
                dc["deafened"] = _deafened;
                dc["inCall"] = _inCall;
            }
        }

        private static IntPtr FindDiscordWindow()
        {
            try
            {
                foreach (var p in Process.GetProcessesByName("Discord"))
                {
                    try
                    {
                        if (p.MainWindowHandle != IntPtr.Zero && !string.IsNullOrEmpty(p.MainWindowTitle))
                            return p.MainWindowHandle;
                    }
                    catch { }
                    finally { try { p.Dispose(); } catch { } }
                }
            }
            catch { }
            return IntPtr.Zero;
        }

        private static bool TryReadSwitchState(AutomationElement el, bool isMuteControl, out bool active)
        {
            active = false;
            if (el == null) return false;
            try
            {
                object patObj;
                if (el.TryGetCurrentPattern(TogglePattern.Pattern, out patObj) && patObj != null)
                {
                    var tp = (TogglePattern)patObj;
                    bool on = (tp.Current.ToggleState == ToggleState.On);
                    // Also check label in case Discord switches label to "Unmute"/"Undeafen"
                    string n = "";
                    try { n = el.Current.Name ?? ""; } catch { }
                    if (!on && !string.IsNullOrEmpty(n))
                    {
                        if (isMuteControl && (n.StartsWith("Unmute", StringComparison.OrdinalIgnoreCase) || n.IndexOf("إلغاء كتم الميكروفون", StringComparison.OrdinalIgnoreCase) >= 0))
                            on = true;
                        else if (!isMuteControl && (n.StartsWith("Undeafen", StringComparison.OrdinalIgnoreCase) || n.IndexOf("إلغاء كتم الصوت", StringComparison.OrdinalIgnoreCase) >= 0))
                            on = true;
                    }
                    active = on;
                    return true;
                }
            }
            catch { }
            return false;
        }

        private static bool SupportsToggle(AutomationElement el)
        {
            bool dummy;
            return TryReadSwitchState(el, true, out dummy);
        }

        private static bool MatchesDeafenName(string n)
        {
            if (string.IsNullOrEmpty(n)) return false;
            return n.Equals("Deafen", StringComparison.OrdinalIgnoreCase)
                || n.Equals("Undeafen", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Deafen ", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Undeafen ", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Deafen(", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Undeafen(", StringComparison.OrdinalIgnoreCase)
                || n.IndexOf("كتم الصوت", StringComparison.OrdinalIgnoreCase) >= 0
                || n.IndexOf("إلغاء كتم الصوت", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static bool MatchesMuteName(string n)
        {
            if (string.IsNullOrEmpty(n)) return false;
            return n.Equals("Mute", StringComparison.OrdinalIgnoreCase)
                || n.Equals("Unmute", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Mute ", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Unmute ", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Mute(", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Unmute(", StringComparison.OrdinalIgnoreCase)
                || n.Equals("كتم", StringComparison.OrdinalIgnoreCase)
                || n.IndexOf("كتم الميكروفون", StringComparison.OrdinalIgnoreCase) >= 0
                || n.IndexOf("إلغاء كتم الميكروفون", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static bool MatchesDisconnectName(string n)
        {
            if (string.IsNullOrEmpty(n)) return false;
            return n.Equals("Disconnect", StringComparison.OrdinalIgnoreCase)
                || n.StartsWith("Disconnect ", StringComparison.OrdinalIgnoreCase)
                || n.IndexOf("قطع الاتصال", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static bool ShareAncestorWithin(AutomationElement a, AutomationElement b, int maxDepth)
        {
            try
            {
                var ancA = new List<AutomationElement>();
                var cur = a;
                for (int i = 0; i < maxDepth && cur != null; i++)
                {
                    cur = TreeWalker.RawViewWalker.GetParent(cur);
                    if (cur != null) ancA.Add(cur);
                }
                cur = b;
                for (int j = 0; j < maxDepth && cur != null; j++)
                {
                    cur = TreeWalker.RawViewWalker.GetParent(cur);
                    if (cur == null) break;
                    foreach (var x in ancA)
                    {
                        if (Automation.Compare(cur, x)) return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private void ScanControls(IntPtr hwnd)
        {
            var root = AutomationElement.FromHandle(hwnd);
            if (root == null) return;

            var btnCond = new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox)
            );
            var btns = root.FindAll(TreeScope.Descendants, btnCond);
            if (btns == null || btns.Count == 0) return;

            var deafCandidates = new List<AutomationElement>();
            var muteCandidates = new List<AutomationElement>();
            AutomationElement foundDisc = null;

            for (int i = 0; i < btns.Count; i++)
            {
                try
                {
                    var b = btns[i];
                    string name = b.Current.Name ?? "";
                    if (MatchesDeafenName(name) && SupportsToggle(b))
                    {
                        deafCandidates.Add(b);
                    }
                    else if (MatchesMuteName(name) && SupportsToggle(b))
                    {
                        muteCandidates.Add(b);
                    }
                    else if (foundDisc == null && MatchesDisconnectName(name))
                    {
                        foundDisc = b;
                    }
                }
                catch { }
            }

            // Pair Mute & Deafen within 3 ancestor levels (handles Discord 2026 split-button <div> wrappers!).
            // If multiple pairs exist, pick the bottom-leftmost pair (Discord's user voice panel!).
            AutomationElement bestMute = null;
            AutomationElement bestDeaf = null;
            double bestScore = double.MinValue;

            foreach (var d in deafCandidates)
            {
                foreach (var m in muteCandidates)
                {
                    if (!ShareAncestorWithin(d, m, 3)) continue;
                    double score = 0;
                    try
                    {
                        var r = m.Current.BoundingRectangle;
                        if (!r.IsEmpty) score = r.Bottom * 2.0 - r.Left;
                    }
                    catch { }
                    if (bestMute == null || score > bestScore)
                    {
                        bestScore = score;
                        bestMute = m;
                        bestDeaf = d;
                    }
                }
            }

            lock (_lock)
            {
                _muteBtn = bestMute;
                _deafenBtn = bestDeaf;
                _disconnectBtn = foundDisc;
                _inCall = (foundDisc != null);
                if (bestMute == null || bestDeaf == null)
                {
                    _uiaDetected = false;
                }
            }
        }

        // 100% SILENT background toggle: NEVER calls UIA Toggle/Invoke (which makes Electron pop Discord to the foreground!).
        // Instead sends the global keybind silently via SendInput and passively reads (read-only!) Discord's switch state ONLY if visible.
        public Dictionary<string, object> SendSilentToggle(string action, string combo)
        {
            AutomationElement mBtn, dBtn;
            bool winFocused;
            bool winVisible;
            lock (_lock)
            {
                mBtn = _muteBtn;
                dBtn = _deafenBtn;
                winFocused = _windowFocused;
                winVisible = _windowVisible;
            }

            bool hasBefore = false;
            bool beforeMute = false, beforeDeaf = false;
            // Only wait for UIA readback if Discord is NOT minimized (minimized Electron freezes its UIA tree!)
            if (action != "disconnect" && winVisible && mBtn != null && dBtn != null)
            {
                hasBefore = TryReadSwitchState(mBtn, true, out beforeMute) && TryReadSwitchState(dBtn, false, out beforeDeaf);
            }

            bool sent = InputController.SendKeyCombo(combo);
            if (!sent)
            {
                return new Dictionary<string, object> {
                    { "ok", false }, { "method", "keybinds" }, { "combo", combo }, { "uiaDetected", false }
                };
            }

            if (hasBefore)
            {
                bool afterRawMute = beforeMute, afterDeaf = beforeDeaf;
                int maxTries = winFocused ? 8 : 4;
                for (int i = 0; i < maxTries; i++)
                {
                    Thread.Sleep(30);
                    if (TryReadSwitchState(mBtn, true, out afterRawMute) && TryReadSwitchState(dBtn, false, out afterDeaf))
                    {
                        if ((action == "deafen" && afterDeaf != beforeDeaf) || (action == "mute" && (afterRawMute != beforeMute || afterDeaf != beforeDeaf)))
                        {
                            bool effMute = afterRawMute || afterDeaf;
                            bool curCall;
                            lock (_lock)
                            {
                                _uiaDetected = true;
                                _muted = effMute;
                                _deafened = afterDeaf;
                                _hasRawUia = true;
                                _lastRawUiaMute = effMute;
                                _lastRawUiaDeaf = afterDeaf;
                                curCall = _inCall;
                            }
                            _emit(new Dictionary<string, object> {
                                { "ev", "discord_live" },
                                { "uiaDetected", true },
                                { "windowVisible", true },
                                { "windowFocused", winFocused },
                                { "uiaChanged", true },
                                { "muted", effMute },
                                { "deafened", afterDeaf },
                                { "inCall", curCall }
                            });
                            return new Dictionary<string, object> {
                                { "ok", true },
                                { "method", "keybinds" },
                                { "combo", combo },
                                { "uiaDetected", true },
                                { "windowFocused", winFocused },
                                { "muted", effMute },
                                { "deafened", afterDeaf },
                                { "inCall", curCall }
                            };
                        }
                    }
                }
            }

            return new Dictionary<string, object> {
                { "ok", true },
                { "method", "keybinds" },
                { "combo", combo },
                { "uiaDetected", false }
            };
        }

        private void Loop()
        {
            while (_running)
            {
                try
                {
                    IntPtr hwnd = FindDiscordWindow();
                    bool visible = (hwnd != IntPtr.Zero) && Native.IsWindowVisible(hwnd) && !Native.IsIconic(hwnd);
                    bool focused = visible && (Native.GetForegroundWindow() == hwnd);

                    if (hwnd == IntPtr.Zero || !visible)
                    {
                        bool wasDetected = false;
                        lock (_lock)
                        {
                            wasDetected = _uiaDetected || _windowFocused || _windowVisible;
                            _uiaDetected = false;
                            _windowVisible = false;
                            _windowFocused = false;
                            if (hwnd == IntPtr.Zero)
                            {
                                _inCall = false;
                                _muteBtn = null;
                                _deafenBtn = null;
                                _disconnectBtn = null;
                                _hasRawUia = false;
                            }
                        }
                        if (hwnd == IntPtr.Zero) _lastHwnd = IntPtr.Zero;
                        if (wasDetected)
                        {
                            _emit(new Dictionary<string, object> {
                                { "ev", "discord_live" },
                                { "uiaDetected", false },
                                { "windowVisible", false },
                                { "windowFocused", false }
                            });
                        }
                        Thread.Sleep(hwnd == IntPtr.Zero ? 1000 : 350);
                        continue;
                    }

                    bool focusChanged = false;
                    lock (_lock)
                    {
                        if (_windowVisible != visible || _windowFocused != focused)
                        {
                            _windowVisible = visible;
                            _windowFocused = focused;
                            focusChanged = true;
                        }
                    }

                    bool needScan;
                    lock (_lock) { needScan = (hwnd != _lastHwnd) || (_muteBtn == null || _deafenBtn == null); }
                    if (needScan && (DateTime.UtcNow - _lastScanUtc).TotalSeconds > 2.5)
                    {
                        _lastHwnd = hwnd;
                        _lastScanUtc = DateTime.UtcNow;
                        try { ScanControls(hwnd); } catch { lock (_lock) { _muteBtn = null; _deafenBtn = null; _uiaDetected = false; } }
                    }

                    AutomationElement mBtn, dBtn;
                    lock (_lock) { mBtn = _muteBtn; dBtn = _deafenBtn; }

                    if (mBtn != null && dBtn != null)
                    {
                        try
                        {
                            bool rawMute, deaf;
                            if (!TryReadSwitchState(mBtn, true, out rawMute) || !TryReadSwitchState(dBtn, false, out deaf))
                            {
                                bool wasDet;
                                lock (_lock)
                                {
                                    wasDet = _uiaDetected;
                                    _muteBtn = null;
                                    _deafenBtn = null;
                                    _uiaDetected = false;
                                }
                                if (wasDet)
                                {
                                    _emit(new Dictionary<string, object> {
                                        { "ev", "discord_live" },
                                        { "uiaDetected", false },
                                        { "windowVisible", visible },
                                        { "windowFocused", focused }
                                    });
                                }
                                Thread.Sleep(450);
                                continue;
                            }
                            bool mute = rawMute || deaf;
                            bool uiaChanged = false;
                            bool shouldEmit = false;
                            bool curCall = false;

                            lock (_lock)
                            {
                                uiaChanged = _hasRawUia && (_lastRawUiaMute != mute || _lastRawUiaDeaf != deaf);
                                _lastRawUiaMute = mute;
                                _lastRawUiaDeaf = deaf;
                                _hasRawUia = true;

                                if (!_uiaDetected || _muted != mute || _deafened != deaf || focusChanged)
                                {
                                    _uiaDetected = true;
                                    _muted = mute;
                                    _deafened = deaf;
                                    shouldEmit = true;
                                }
                                curCall = _inCall;
                            }

                            if (shouldEmit)
                            {
                                _emit(new Dictionary<string, object> {
                                    { "ev", "discord_live" },
                                    { "uiaDetected", true },
                                    { "windowVisible", visible },
                                    { "windowFocused", focused },
                                    { "uiaChanged", uiaChanged },
                                    { "muted", mute },
                                    { "deafened", deaf },
                                    { "inCall", curCall }
                                });
                            }

                            // Periodically refresh in-call / Disconnect button status every 8s when visible
                            if ((DateTime.UtcNow - _lastCallScanUtc).TotalSeconds > 8.0)
                            {
                                _lastCallScanUtc = DateTime.UtcNow;
                                try
                                {
                                    var root = AutomationElement.FromHandle(hwnd);
                                    if (root != null)
                                    {
                                        var disc = root.FindFirst(TreeScope.Descendants,
                                            new PropertyCondition(AutomationElement.NameProperty, "Disconnect"));
                                        bool nowInCall = (disc != null);
                                        bool callChanged = false;
                                        lock (_lock)
                                        {
                                            _disconnectBtn = disc;
                                            if (_inCall != nowInCall) { _inCall = nowInCall; callChanged = true; }
                                        }
                                        if (callChanged)
                                        {
                                            _emit(new Dictionary<string, object> {
                                                { "ev", "discord_live" },
                                                { "uiaDetected", true },
                                                { "windowVisible", visible },
                                                { "windowFocused", focused },
                                                { "uiaChanged", false },
                                                { "muted", mute },
                                                { "deafened", deaf },
                                                { "inCall", nowInCall }
                                            });
                                        }
                                    }
                                }
                                catch { }
                            }
                        }
                        catch
                        {
                            bool wasDet;
                            lock (_lock) { wasDet = _uiaDetected; _muteBtn = null; _deafenBtn = null; _uiaDetected = false; }
                            if (wasDet) _emit(new Dictionary<string, object> { { "ev", "discord_live" }, { "uiaDetected", false } });
                        }
                    }
                }
                catch { }

                Thread.Sleep(250);
            }
        }
    }

    // ==================== PASSIVE GLOBAL PHYSICAL HOTKEY WATCHER (WH_KEYBOARD_LL) ====================
    internal sealed class DiscordHotkeyWatcher
    {
        private readonly Action<Dictionary<string, object>> _emit;
        private readonly object _cfgLock = new object();
        private List<ushort> _muteVks = new List<ushort>();
        private List<ushort> _deafenVks = new List<ushort>();
        private List<ushort> _discVks = new List<ushort>();
        private readonly HashSet<uint> _downVks = new HashSet<uint>();
        private long _lastFireTicks = 0;

        private Thread _thread;
        private uint _threadId = 0;
        private IntPtr _hook = IntPtr.Zero;
        private Native.LowLevelKeyboardProc _procDelegate;
        private volatile bool _running = false;

        public DiscordHotkeyWatcher(Action<Dictionary<string, object>> emit)
        {
            _emit = emit;
            _procDelegate = HookCallback;
        }

        public void SetKeybinds(string muteCombo, string deafenCombo, string disconnectCombo)
        {
            lock (_cfgLock)
            {
                _muteVks = InputController.ParseComboVks(muteCombo);
                _deafenVks = InputController.ParseComboVks(deafenCombo);
                _discVks = InputController.ParseComboVks(disconnectCombo);
            }
        }

        public void Start()
        {
            if (_running) return;
            _running = true;
            _thread = new Thread(PumpLoop);
            _thread.IsBackground = true;
            _thread.Start();
        }

        public void Stop()
        {
            _running = false;
            if (_threadId != 0)
            {
                try { Native.PostThreadMessage(_threadId, Native.WM_QUIT, IntPtr.Zero, IntPtr.Zero); } catch { }
            }
        }

        private void PumpLoop()
        {
            _threadId = Native.GetCurrentThreadId();
            try
            {
                IntPtr hMod = IntPtr.Zero;
                using (var cur = Process.GetCurrentProcess())
                using (var mod = cur.MainModule)
                {
                    if (mod != null) hMod = Native.GetModuleHandle(mod.ModuleName);
                }
                _hook = Native.SetWindowsHookEx(Native.WH_KEYBOARD_LL, _procDelegate, hMod, 0);
                if (_hook == IntPtr.Zero) return;

                Native.MSG msg;
                while (_running && Native.GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
                {
                    Native.TranslateMessage(ref msg);
                    Native.DispatchMessage(ref msg);
                }
            }
            catch { }
            finally
            {
                if (_hook != IntPtr.Zero) { try { Native.UnhookWindowsHookEx(_hook); } catch { } _hook = IntPtr.Zero; }
            }
        }

        private static bool IsVkPressed(ushort vk)
        {
            return (Native.GetAsyncKeyState(vk) & 0x8000) != 0;
        }

        private static bool MatchesCombo(List<ushort> combo, uint pressedVk)
        {
            if (combo == null || combo.Count == 0) return false;
            if (combo.Count == 1)
            {
                ushort target = combo[0];
                if (pressedVk == target) return true;
                // Handle generic Alt/Ctrl/Shift match if user bound generic name
                if (target == 0x12 && (pressedVk == 0xA4 || pressedVk == 0xA5)) return true;
                if (target == 0x11 && (pressedVk == 0xA2 || pressedVk == 0xA3)) return true;
                if (target == 0x10 && (pressedVk == 0xA0 || pressedVk == 0xA1)) return true;
                return false;
            }
            // Multi-key combo: trigger key is last item, all earlier modifiers must be held
            ushort last = combo[combo.Count - 1];
            if (pressedVk != last) return false;
            for (int i = 0; i < combo.Count - 1; i++)
            {
                ushort mod = combo[i];
                bool held = IsVkPressed(mod)
                    || (mod == 0xA2 && IsVkPressed(0xA3))
                    || (mod == 0xA4 && IsVkPressed(0xA5))
                    || (mod == 0xA0 && IsVkPressed(0xA1));
                if (!held) return false;
            }
            return true;
        }

        private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int wm = wParam.ToInt32();
                var kb = (Native.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Native.KBDLLHOOKSTRUCT));
                // Ignore synthetic SendInput events (LLKHF_INJECTED) so NexusHub never double-toggles itself!
                if ((kb.flags & Native.LLKHF_INJECTED) == 0)
                {
                    if (wm == Native.WM_KEYUP || wm == Native.WM_SYSKEYUP)
                    {
                        _downVks.Remove(kb.vkCode);
                    }
                    else if (wm == Native.WM_KEYDOWN || wm == Native.WM_SYSKEYDOWN)
                    {
                        if (_downVks.Add(kb.vkCode))
                        {
                            string matched = null;
                            lock (_cfgLock)
                            {
                                if (MatchesCombo(_muteVks, kb.vkCode)) matched = "mute";
                                else if (MatchesCombo(_deafenVks, kb.vkCode)) matched = "deafen";
                                else if (MatchesCombo(_discVks, kb.vkCode)) matched = "disconnect";
                            }
                            if (matched != null)
                            {
                                long nowTicks = DateTime.UtcNow.Ticks;
                                if (nowTicks - _lastFireTicks > 150 * TimeSpan.TicksPerMillisecond)
                                {
                                    _lastFireTicks = nowTicks;
                                    string act = matched;
                                    ThreadPool.QueueUserWorkItem(delegate
                                    {
                                        try
                                        {
                                            _emit(new Dictionary<string, object> {
                                                { "ev", "discord_hotkey" },
                                                { "action", act }
                                            });
                                        }
                                        catch { }
                                    });
                                }
                            }
                        }
                    }
                }
            }
            return Native.CallNextHookEx(_hook, nCode, wParam, lParam);
        }
    }

    // ==================== LIVE PC SYSTEM AUDIO LOOPBACK STREAMER (WASAPI) ====================
    internal sealed class AudioLoopbackStreamer
    {
        [DllImport("ole32.dll")]
        private static extern int CoInitializeEx(IntPtr pvReserved, uint dwCoInit);

        [DllImport("ole32.dll")]
        private static extern void CoUninitialize();

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumeratorComObj { }

        [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumeratorLb
        {
            [PreserveSig] int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
            [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDeviceLb ppDevice);
        }

        [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceLb
        {
            [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
            [PreserveSig] int OpenPropertyStore(int stgmAccess, out IntPtr ppProperties);
            [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        }

        [Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioClientLb
        {
            [PreserveSig] int Initialize(int ShareMode, uint StreamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr AudioSessionGuid);
            [PreserveSig] int GetBufferSize(out uint pNumBufferFrames);
            [PreserveSig] int GetStreamLatency(out long phnsLatency);
            [PreserveSig] int GetCurrentPadding(out uint pNumPaddingFrames);
            [PreserveSig] int IsFormatSupported(int ShareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
            [PreserveSig] int GetMixFormat(out IntPtr ppDeviceFormat);
            [PreserveSig] int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
            [PreserveSig] int Start();
            [PreserveSig] int Stop();
            [PreserveSig] int Reset();
            [PreserveSig] int SetEventHandle(IntPtr eventHandle);
            [PreserveSig] int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
        }

        [Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioCaptureClientLb
        {
            [PreserveSig] int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
            [PreserveSig] int ReleaseBuffer(uint NumFramesRead);
            [PreserveSig] int GetNextPacketSize(out uint pNumFramesInNextPacket);
        }

        private readonly Action<string> _emitRaw;
        private readonly object _sync = new object();
        private volatile bool _running = false;
        private Thread _thread = null;

        public AudioLoopbackStreamer(Action<string> emitRaw)
        {
            _emitRaw = emitRaw;
        }

        public void Start()
        {
            lock (_sync)
            {
                if (_running) return;
                _running = true;
                _thread = new Thread(CaptureLoop);
                _thread.IsBackground = true;
                _thread.Priority = ThreadPriority.AboveNormal;
                _thread.Start();
            }
        }

        public void Stop()
        {
            Thread th;
            lock (_sync)
            {
                if (!_running) return;
                _running = false;
                th = _thread;
                _thread = null;
            }
            try { if (th != null && th.IsAlive) th.Join(600); } catch { }
        }

        private static string GetDefaultRenderDeviceId(IMMDeviceEnumeratorLb enumerator)
        {
            IMMDeviceLb dev = null;
            try
            {
                if (enumerator.GetDefaultAudioEndpoint(0, 0, out dev) == 0 && dev != null)
                {
                    string id;
                    if (dev.GetId(out id) == 0) return id ?? "";
                }
            }
            catch { }
            finally
            {
                if (dev != null) try { Marshal.ReleaseComObject(dev); } catch { }
            }
            return "";
        }

        private static short FloatToInt16(float v)
        {
            if (float.IsNaN(v) || float.IsInfinity(v)) return 0;
            if (v > 1.0f) v = 1.0f;
            else if (v < -1.0f) v = -1.0f;
            int iv = (int)(v * 32767.0f);
            if (iv > 32767) iv = 32767;
            if (iv < -32768) iv = -32768;
            return (short)iv;
        }

        private unsafe void CaptureLoop()
        {
            int coHr = CoInitializeEx(IntPtr.Zero, 0); // COINIT_MULTITHREADED
            try
            {
                while (_running)
                {
                    IMMDeviceEnumeratorLb enumerator = null;
                    IMMDeviceLb device = null;
                    IAudioClientLb audioClient = null;
                    IAudioCaptureClientLb capClient = null;
                    IntPtr fmtPtr = IntPtr.Zero;
                    try
                    {
                        enumerator = (IMMDeviceEnumeratorLb)(new MMDeviceEnumeratorComObj());
                        int hr = enumerator.GetDefaultAudioEndpoint(0, 0, out device); // eRender=0, eConsole=0
                        if (hr != 0 || device == null)
                        {
                            Thread.Sleep(450);
                            continue;
                        }
                        string activeDevId = "";
                        try { device.GetId(out activeDevId); } catch { }

                        Guid iidAudioClient = typeof(IAudioClientLb).GUID;
                        object acObj;
                        hr = device.Activate(ref iidAudioClient, 23, IntPtr.Zero, out acObj);
                        if (hr != 0 || acObj == null)
                        {
                            Thread.Sleep(450);
                            continue;
                        }
                        audioClient = (IAudioClientLb)acObj;

                        hr = audioClient.GetMixFormat(out fmtPtr);
                        if (hr != 0 || fmtPtr == IntPtr.Zero)
                        {
                            Thread.Sleep(450);
                            continue;
                        }

                        ushort wFormatTag = (ushort)Marshal.ReadInt16(fmtPtr, 0);
                        ushort nChannels = (ushort)Marshal.ReadInt16(fmtPtr, 2);
                        uint nSamplesPerSec = (uint)Marshal.ReadInt32(fmtPtr, 4);
                        ushort nBlockAlign = (ushort)Marshal.ReadInt16(fmtPtr, 12);
                        ushort wBitsPerSample = (ushort)Marshal.ReadInt16(fmtPtr, 14);
                        bool isFloat = (wFormatTag == 3) || (wFormatTag == 0xFFFE && Marshal.ReadInt32(fmtPtr, 24) == 3);
                        if (nChannels == 0 || nSamplesPerSec == 0 || nBlockAlign == 0)
                        {
                            Thread.Sleep(450);
                            continue;
                        }

                        // AUDCLNT_SHAREMODE_SHARED = 0, AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000
                        hr = audioClient.Initialize(0, 0x00020000u, 400000L, 0L, fmtPtr, IntPtr.Zero);
                        if (hr != 0)
                        {
                            Thread.Sleep(450);
                            continue;
                        }

                        Guid iidCapture = typeof(IAudioCaptureClientLb).GUID;
                        object capObj;
                        hr = audioClient.GetService(ref iidCapture, out capObj);
                        if (hr != 0 || capObj == null)
                        {
                            Thread.Sleep(450);
                            continue;
                        }
                        capClient = (IAudioCaptureClientLb)capObj;

                        hr = audioClient.Start();
                        if (hr != 0)
                        {
                            Thread.Sleep(450);
                            continue;
                        }

                        int decim = nSamplesPerSec > 48000 ? Math.Max(1, (int)(nSamplesPerSec / 48000)) : 1;
                        int outRate = (int)(nSamplesPerSec / (uint)decim);
                        int targetOutFrames = Math.Max(480, outRate / 32); // ~31ms chunks (~32 packets/sec)
                        byte[] batchBuf = new byte[targetOutFrames * 4 * 2];
                        int batchBytes = 0;
                        int silentTrailingChunks = 0;
                        int devCheckCounter = 0;
                        long lastEmitTick = Environment.TickCount;

                        while (_running)
                        {
                            if (++devCheckCounter >= 120)
                            {
                                devCheckCounter = 0;
                                string curId = GetDefaultRenderDeviceId(enumerator);
                                if (!string.IsNullOrEmpty(curId) && !string.Equals(curId, activeDevId, StringComparison.OrdinalIgnoreCase))
                                {
                                    break; // Seamless switch when user plugs in headphones / changes speaker!
                                }
                            }

                            uint pktFrames = 0;
                            hr = capClient.GetNextPacketSize(out pktFrames);
                            if (hr != 0) break;

                            if (pktFrames == 0)
                            {
                                if (batchBytes > 0 && (Environment.TickCount - lastEmitTick) > 35)
                                {
                                    _emitRaw("PCAUDIO:" + outRate + ":2:" + Convert.ToBase64String(batchBuf, 0, batchBytes));
                                    batchBytes = 0;
                                    lastEmitTick = Environment.TickCount;
                                }
                                Thread.Sleep(10);
                                continue;
                            }

                            while (pktFrames > 0 && _running)
                            {
                                IntPtr dataPtr;
                                uint framesRead;
                                uint flags;
                                ulong devPos;
                                ulong qpcPos;
                                hr = capClient.GetBuffer(out dataPtr, out framesRead, out flags, out devPos, out qpcPos);
                                if (hr != 0) { pktFrames = 0; break; }

                                try
                                {
                                    bool isSilent = (flags & 0x02u) != 0 || dataPtr == IntPtr.Zero;
                                    if (isSilent)
                                    {
                                        if (silentTrailingChunks < 2)
                                        {
                                            int outCount = (int)(framesRead / (uint)decim);
                                            int needBytes = outCount * 4;
                                            if (batchBytes + needBytes > batchBuf.Length)
                                            {
                                                if (batchBytes > 0)
                                                {
                                                    _emitRaw("PCAUDIO:" + outRate + ":2:" + Convert.ToBase64String(batchBuf, 0, batchBytes));
                                                    batchBytes = 0;
                                                    lastEmitTick = Environment.TickCount;
                                                }
                                                if (needBytes > batchBuf.Length) batchBuf = new byte[needBytes * 2];
                                            }
                                            Array.Clear(batchBuf, batchBytes, needBytes);
                                            batchBytes += needBytes;
                                            silentTrailingChunks++;
                                        }
                                    }
                                    else
                                    {
                                        byte* src = (byte*)dataPtr.ToPointer();
                                        int stepBytes = nBlockAlign * decim;
                                        int outCount = (int)(framesRead / (uint)decim);
                                        int needBytes = outCount * 4;
                                        if (batchBytes + needBytes > batchBuf.Length)
                                        {
                                            if (batchBytes > 0)
                                            {
                                                _emitRaw("PCAUDIO:" + outRate + ":2:" + Convert.ToBase64String(batchBuf, 0, batchBytes));
                                                batchBytes = 0;
                                                lastEmitTick = Environment.TickCount;
                                            }
                                            if (needBytes > batchBuf.Length) batchBuf = new byte[needBytes * 2];
                                        }

                                        int peak = 0;
                                        int dstOff = batchBytes;
                                        for (int f = 0; f < outCount; f++)
                                        {
                                            byte* fp = src + (f * stepBytes);
                                            short l = 0, r = 0;
                                            if (isFloat && wBitsPerSample == 32)
                                            {
                                                float* fptr = (float*)fp;
                                                float fl = fptr[0];
                                                float fr = nChannels > 1 ? fptr[1] : fl;
                                                if (nChannels >= 6)
                                                {
                                                    // Fold 5.1/7.1 center & surrounds gently into stereo L/R
                                                    float fc = fptr[2] * 0.707f;
                                                    fl = fl + fc + fptr[4] * 0.5f;
                                                    fr = fr + fc + fptr[5] * 0.5f;
                                                }
                                                l = FloatToInt16(fl);
                                                r = FloatToInt16(fr);
                                            }
                                            else if (!isFloat && wBitsPerSample == 16)
                                            {
                                                short* sptr = (short*)fp;
                                                l = sptr[0];
                                                r = nChannels > 1 ? sptr[1] : l;
                                            }
                                            else if (!isFloat && wBitsPerSample == 32)
                                            {
                                                int* iptr = (int*)fp;
                                                l = (short)(iptr[0] >> 16);
                                                r = nChannels > 1 ? (short)(iptr[1] >> 16) : l;
                                            }
                                            else if (!isFloat && wBitsPerSample == 24)
                                            {
                                                l = (short)((fp[1] | (fp[2] << 8)));
                                                r = nChannels > 1 ? (short)((fp[4] | (fp[5] << 8))) : l;
                                            }

                                            int al = l < 0 ? -l : l;
                                            int ar = r < 0 ? -r : r;
                                            if (al > peak) peak = al;
                                            if (ar > peak) peak = ar;

                                            batchBuf[dstOff++] = (byte)(l & 0xFF);
                                            batchBuf[dstOff++] = (byte)((l >> 8) & 0xFF);
                                            batchBuf[dstOff++] = (byte)(r & 0xFF);
                                            batchBuf[dstOff++] = (byte)((r >> 8) & 0xFF);
                                        }

                                        if (peak > 4)
                                        {
                                            silentTrailingChunks = 0;
                                            batchBytes = dstOff;
                                        }
                                        else if (silentTrailingChunks < 2)
                                        {
                                            silentTrailingChunks++;
                                            batchBytes = dstOff;
                                        }
                                    }
                                }
                                finally
                                {
                                    capClient.ReleaseBuffer(framesRead);
                                }

                                if (batchBytes >= targetOutFrames * 4)
                                {
                                    _emitRaw("PCAUDIO:" + outRate + ":2:" + Convert.ToBase64String(batchBuf, 0, batchBytes));
                                    batchBytes = 0;
                                    lastEmitTick = Environment.TickCount;
                                }

                                hr = capClient.GetNextPacketSize(out pktFrames);
                                if (hr != 0) break;
                            }
                            if (hr != 0) break;
                        }
                    }
                    catch
                    {
                        Thread.Sleep(400);
                    }
                    finally
                    {
                        if (audioClient != null) try { audioClient.Stop(); } catch { }
                        if (fmtPtr != IntPtr.Zero) try { Marshal.FreeCoTaskMem(fmtPtr); } catch { }
                        if (capClient != null) try { Marshal.ReleaseComObject(capClient); } catch { }
                        if (audioClient != null) try { Marshal.ReleaseComObject(audioClient); } catch { }
                        if (device != null) try { Marshal.ReleaseComObject(device); } catch { }
                        if (enumerator != null) try { Marshal.ReleaseComObject(enumerator); } catch { }
                    }
                }
            }
            finally
            {
                if (coHr == 0 || coHr == 1) CoUninitialize();
            }
        }
    }

    // ==================== MAIN ENTRY ====================
    internal static class Program
    {
        private static readonly object OutLock = new object();
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };

        private static void Emit(Dictionary<string, object> obj)
        {
            string line = Json.Serialize(obj);
            lock (OutLock)
            {
                Console.Out.WriteLine(line);
                Console.Out.Flush();
            }
        }

        private static void EmitRawLine(string line)
        {
            if (string.IsNullOrEmpty(line)) return;
            lock (OutLock)
            {
                Console.Out.WriteLine(line);
                Console.Out.Flush();
            }
        }

        private static int _saveDialogOpen = 0;

        private static string GetCurrentDesktopName()
        {
            try
            {
                IntPtr hDesk = Native.GetThreadDesktop(Native.GetCurrentThreadId());
                if (hDesk == IntPtr.Zero) return "";
                byte[] buf = new byte[512];
                int need = 0;
                if (Native.GetUserObjectInformationW(hDesk, 2, buf, buf.Length, out need) && need >= 2)
                {
                    return Encoding.Unicode.GetString(buf, 0, Math.Max(0, need - 2)).TrimEnd('\0');
                }
            }
            catch { }
            return "";
        }

        private static bool IsInteractiveDefaultDesktop()
        {
            string name = GetCurrentDesktopName();
            return string.Equals(name, "Default", StringComparison.OrdinalIgnoreCase);
        }

        private static void RunStaSaveFileDialogAsync(string reqId, string title, string initialDir, string defaultName)
        {
            if (!IsInteractiveDefaultDesktop())
            {
                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> {
                        { "interactive", false },
                        { "cancelled", false },
                        { "path", "" },
                        { "desktop", GetCurrentDesktopName() }
                    } }
                });
                return;
            }
            if (Interlocked.CompareExchange(ref _saveDialogOpen, 1, 0) != 0)
            {
                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> {
                        { "interactive", true },
                        { "busy", true },
                        { "cancelled", true },
                        { "path", "" }
                    } }
                });
                return;
            }

            var th = new Thread(delegate()
            {
                string chosen = "";
                bool cancelled = true;
                try
                {
                    using (var owner = new Form())
                    {
                        owner.TopMost = true;
                        owner.StartPosition = FormStartPosition.CenterScreen;
                        owner.ShowInTaskbar = false;
                        owner.FormBorderStyle = FormBorderStyle.None;
                        owner.Opacity = 0.0;
                        owner.Size = new Size(1, 1);
                        owner.Show();
                        try { Native.SetForegroundWindow(owner.Handle); } catch { }
                        owner.Activate();

                        using (var dlg = new SaveFileDialog())
                        {
                            dlg.Title = string.IsNullOrEmpty(title) ? "Save Phone Screenshot As — Knit" : title;
                            dlg.Filter = "PNG Image (*.png)|*.png|All Files (*.*)|*.*";
                            dlg.DefaultExt = "png";
                            dlg.AddExtension = true;
                            if (!string.IsNullOrEmpty(initialDir) && Directory.Exists(initialDir))
                                dlg.InitialDirectory = initialDir;
                            if (!string.IsNullOrEmpty(defaultName))
                                dlg.FileName = defaultName;

                            var res = dlg.ShowDialog(owner);
                            if (res == DialogResult.OK && !string.IsNullOrEmpty(dlg.FileName))
                            {
                                chosen = dlg.FileName;
                                cancelled = false;
                            }
                        }
                        owner.Close();
                    }
                }
                catch { }
                finally
                {
                    Interlocked.Exchange(ref _saveDialogOpen, 0);
                }

                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> {
                        { "interactive", true },
                        { "cancelled", cancelled },
                        { "path", chosen }
                    } }
                });
            });
            th.IsBackground = true;
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
        }

        private static int _pickFilesOpen = 0;
        private static int _pickFolderOpen = 0;

        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
        private class FileOpenDialogCom { }

        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IFileOpenDialogCom
        {
            [PreserveSig] int Show(IntPtr parent);
            void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
            void SetFileTypeIndex(uint iFileType);
            void GetFileTypeIndex(out uint piFileType);
            void Advise(IntPtr pfde, out uint pdwCookie);
            void Unadvise(uint dwCookie);
            void SetOptions(uint fos);
            void GetOptions(out uint pfos);
            void SetDefaultFolder(IShellItemCom psi);
            void SetFolder(IShellItemCom psi);
            void GetFolder(out IShellItemCom ppsi);
            void GetCurrentSelection(out IShellItemCom ppsi);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
            void GetResult(out IShellItemCom ppsi);
        }

        [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellItemCom
        {
            void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
            void GetParent(out IShellItemCom ppsi);
            void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
            void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);
            void Compare(IShellItemCom psi, uint hint, out int piOrder);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
        private static extern int SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, out IShellItemCom ppv);

        private static string TryShowModernFolderPicker(IntPtr ownerHwnd, string title, string initialDir)
        {
            IFileOpenDialogCom dlg = null;
            try
            {
                dlg = (IFileOpenDialogCom)new FileOpenDialogCom();
                uint opts = 0;
                dlg.GetOptions(out opts);
                // FOS_PICKFOLDERS (0x20) | FOS_FORCEFILESYSTEM (0x40) | FOS_PATHMUSTEXIST (0x800)
                dlg.SetOptions(opts | 0x20u | 0x40u | 0x800u);
                if (!string.IsNullOrEmpty(title)) dlg.SetTitle(title);
                if (!string.IsNullOrEmpty(initialDir) && Directory.Exists(initialDir))
                {
                    Guid iidShellItem = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");
                    IShellItemCom initItem = null;
                    if (SHCreateItemFromParsingName(initialDir, IntPtr.Zero, ref iidShellItem, out initItem) == 0 && initItem != null)
                    {
                        try { dlg.SetFolder(initItem); } finally { Marshal.ReleaseComObject(initItem); }
                    }
                }
                int hr = dlg.Show(ownerHwnd);
                if (hr == 0)
                {
                    IShellItemCom resItem = null;
                    dlg.GetResult(out resItem);
                    if (resItem != null)
                    {
                        try
                        {
                            string fsPath;
                            resItem.GetDisplayName(0x80058000u, out fsPath); // SIGDN_FILESYSPATH
                            return fsPath ?? "";
                        }
                        finally { Marshal.ReleaseComObject(resItem); }
                    }
                }
                return null; // cancelled
            }
            catch
            {
                return "__FALLBACK__";
            }
            finally
            {
                if (dlg != null) { try { Marshal.ReleaseComObject(dlg); } catch { } }
            }
        }

        private static void RunStaPickFilesDialogAsync(string reqId, string title, string initialDir)
        {
            if (Interlocked.CompareExchange(ref _pickFilesOpen, 1, 0) != 0)
            {
                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> { { "interactive", true }, { "cancelled", true }, { "busy", true }, { "paths", new string[0] } } }
                });
                return;
            }
            var th = new Thread(delegate()
            {
                string[] chosen = new string[0];
                bool cancelled = true;
                try
                {
                    using (var owner = new Form())
                    {
                        owner.TopMost = true;
                        owner.StartPosition = FormStartPosition.CenterScreen;
                        owner.ShowInTaskbar = false;
                        owner.FormBorderStyle = FormBorderStyle.None;
                        owner.Opacity = 0.0;
                        owner.Size = new Size(1, 1);
                        owner.Show();
                        try { Native.SetForegroundWindow(owner.Handle); } catch { }
                        owner.Activate();

                        using (var dlg = new OpenFileDialog())
                        {
                            dlg.Title = string.IsNullOrEmpty(title) ? "Select Files to Send — Knit" : title;
                            dlg.Filter = "All Files (*.*)|*.*";
                            dlg.Multiselect = true;
                            dlg.CheckFileExists = true;
                            if (!string.IsNullOrEmpty(initialDir) && Directory.Exists(initialDir))
                                dlg.InitialDirectory = initialDir;
                            if (dlg.ShowDialog(owner) == DialogResult.OK && dlg.FileNames != null && dlg.FileNames.Length > 0)
                            {
                                chosen = dlg.FileNames;
                                cancelled = false;
                            }
                        }
                        owner.Close();
                    }
                }
                catch { }
                finally { Interlocked.Exchange(ref _pickFilesOpen, 0); }

                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> { { "interactive", true }, { "cancelled", cancelled }, { "paths", chosen } } }
                });
            });
            th.IsBackground = true;
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
        }

        private static void RunStaPickFolderDialogAsync(string reqId, string title, string initialDir)
        {
            if (Interlocked.CompareExchange(ref _pickFolderOpen, 1, 0) != 0)
            {
                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> { { "interactive", true }, { "cancelled", true }, { "busy", true }, { "path", "" } } }
                });
                return;
            }
            var th = new Thread(delegate()
            {
                string chosen = "";
                bool cancelled = true;
                try
                {
                    using (var owner = new Form())
                    {
                        owner.TopMost = true;
                        owner.StartPosition = FormStartPosition.CenterScreen;
                        owner.ShowInTaskbar = false;
                        owner.FormBorderStyle = FormBorderStyle.None;
                        owner.Opacity = 0.0;
                        owner.Size = new Size(1, 1);
                        owner.Show();
                        try { Native.SetForegroundWindow(owner.Handle); } catch { }
                        owner.Activate();

                        string modern = TryShowModernFolderPicker(owner.Handle, string.IsNullOrEmpty(title) ? "Choose Destination Folder — Knit" : title, initialDir);
                        if (modern == "__FALLBACK__")
                        {
                            using (var fbd = new FolderBrowserDialog())
                            {
                                fbd.Description = string.IsNullOrEmpty(title) ? "Choose Destination Folder — Knit" : title;
                                if (!string.IsNullOrEmpty(initialDir) && Directory.Exists(initialDir))
                                    fbd.SelectedPath = initialDir;
                                if (fbd.ShowDialog(owner) == DialogResult.OK && !string.IsNullOrEmpty(fbd.SelectedPath))
                                {
                                    chosen = fbd.SelectedPath;
                                    cancelled = false;
                                }
                            }
                        }
                        else if (!string.IsNullOrEmpty(modern))
                        {
                            chosen = modern;
                            cancelled = false;
                        }
                        owner.Close();
                    }
                }
                catch { }
                finally { Interlocked.Exchange(ref _pickFolderOpen, 0); }

                Emit(new Dictionary<string, object> {
                    { "id", reqId },
                    { "ok", new Dictionary<string, object> { { "interactive", true }, { "cancelled", cancelled }, { "path", chosen } } }
                });
            });
            th.IsBackground = true;
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
        }

        private static string TryReadWin32ClipboardText()
        {
            for (int attempt = 0; attempt < 12; attempt++)
            {
                if (Native.OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        if (Native.IsClipboardFormatAvailable(Native.CF_UNICODETEXT))
                        {
                            IntPtr hData = Native.GetClipboardData(Native.CF_UNICODETEXT);
                            if (hData != IntPtr.Zero)
                            {
                                IntPtr ptr = Native.GlobalLock(hData);
                                if (ptr != IntPtr.Zero)
                                {
                                    try
                                    {
                                        string s = Marshal.PtrToStringUni(ptr);
                                        if (!string.IsNullOrEmpty(s)) return s;
                                    }
                                    finally { Native.GlobalUnlock(hData); }
                                }
                            }
                        }
                        if (Native.IsClipboardFormatAvailable(Native.CF_TEXT))
                        {
                            IntPtr hData = Native.GetClipboardData(Native.CF_TEXT);
                            if (hData != IntPtr.Zero)
                            {
                                IntPtr ptr = Native.GlobalLock(hData);
                                if (ptr != IntPtr.Zero)
                                {
                                    try
                                    {
                                        string s = Marshal.PtrToStringAnsi(ptr);
                                        if (!string.IsNullOrEmpty(s)) return s;
                                    }
                                    finally { Native.GlobalUnlock(hData); }
                                }
                            }
                        }
                        if (Native.IsClipboardFormatAvailable(Native.CF_OEMTEXT))
                        {
                            IntPtr hData = Native.GetClipboardData(Native.CF_OEMTEXT);
                            if (hData != IntPtr.Zero)
                            {
                                IntPtr ptr = Native.GlobalLock(hData);
                                if (ptr != IntPtr.Zero)
                                {
                                    try
                                    {
                                        string s = Marshal.PtrToStringAnsi(ptr);
                                        if (!string.IsNullOrEmpty(s)) return s;
                                    }
                                    finally { Native.GlobalUnlock(hData); }
                                }
                            }
                        }
                        // Clipboard opened cleanly, just doesn't hold CF_UNICODETEXT/CF_TEXT right now
                        return "";
                    }
                    finally
                    {
                        Native.CloseClipboard();
                    }
                }
                Thread.Sleep(25);
            }
            return "";
        }

        private static bool TryWriteWin32ClipboardText(string text)
        {
            if (text == null) return false;
            byte[] bytes = Encoding.Unicode.GetBytes(text + "\0");
            for (int attempt = 0; attempt < 10; attempt++)
            {
                if (Native.OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        Native.EmptyClipboard();
                        IntPtr hGlobal = Native.GlobalAlloc(Native.GMEM_MOVEABLE, (UIntPtr)bytes.Length);
                        if (hGlobal == IntPtr.Zero) return false;
                        IntPtr ptr = Native.GlobalLock(hGlobal);
                        if (ptr == IntPtr.Zero)
                        {
                            Native.GlobalFree(hGlobal);
                            return false;
                        }
                        try { Marshal.Copy(bytes, 0, ptr, bytes.Length); }
                        finally { Native.GlobalUnlock(hGlobal); }
                        if (Native.SetClipboardData(Native.CF_UNICODETEXT, hGlobal) == IntPtr.Zero)
                        {
                            Native.GlobalFree(hGlobal);
                            return false;
                        }
                        return true;
                    }
                    finally
                    {
                        Native.CloseClipboard();
                    }
                }
                Thread.Sleep(25);
            }
            return false;
        }

        private static T AwaitWinRtOp<T>(Windows.Foundation.IAsyncOperation<T> op, int timeoutMs)
        {
            if (op == null) return default(T);
            using (var done = new ManualResetEventSlim(false))
            {
                op.Completed = delegate(Windows.Foundation.IAsyncOperation<T> info, Windows.Foundation.AsyncStatus status)
                {
                    try { done.Set(); } catch { }
                };
                if (op.Status != Windows.Foundation.AsyncStatus.Started) done.Set();
                if (!done.Wait(timeoutMs)) return default(T);
                if (op.Status == Windows.Foundation.AsyncStatus.Completed) return op.GetResults();
                return default(T);
            }
        }

        private static string TryReadWinRtClipboardHistoryText()
        {
            try
            {
                if (!Windows.ApplicationModel.DataTransfer.Clipboard.IsHistoryEnabled()) return "";
                var histRes = AwaitWinRtOp(Windows.ApplicationModel.DataTransfer.Clipboard.GetHistoryItemsAsync(), 900);
                if (histRes == null || histRes.Status != Windows.ApplicationModel.DataTransfer.ClipboardHistoryItemsResultStatus.Success)
                    return "";
                var items = histRes.Items;
                if (items == null || items.Count == 0) return "";
                int limit = Math.Min(items.Count, 15);
                for (int i = 0; i < limit; i++)
                {
                    try
                    {
                        var content = items[i].Content;
                        if (content != null && content.Contains(Windows.ApplicationModel.DataTransfer.StandardDataFormats.Text))
                        {
                            string t = AwaitWinRtOp(content.GetTextAsync(), 500);
                            if (!string.IsNullOrEmpty(t)) return t;
                        }
                    }
                    catch { }
                }
            }
            catch { }
            return "";
        }

        private static string StripHtmlFragment(string html)
        {
            if (string.IsNullOrEmpty(html)) return "";
            int start = html.IndexOf("<!--StartFragment-->", StringComparison.OrdinalIgnoreCase);
            if (start >= 0) html = html.Substring(start + 20);
            int end = html.IndexOf("<!--EndFragment-->", StringComparison.OrdinalIgnoreCase);
            if (end >= 0) html = html.Substring(0, end);
            var sb = new StringBuilder(html.Length);
            bool inTag = false;
            for (int i = 0; i < html.Length; i++)
            {
                char c = html[i];
                if (c == '<') { inTag = true; continue; }
                if (c == '>') { inTag = false; continue; }
                if (!inTag) sb.Append(c);
            }
            return System.Net.WebUtility.HtmlDecode(sb.ToString()).Trim();
        }

        private static string RunStaClipboard(string textToSet)
        {
            if (textToSet == null)
            {
                // Tier 1: Direct Win32 OpenClipboard + CF_UNICODETEXT (12 retries x 25ms — immune to OLE CLIPBRD_E_CANT_OPEN!)
                string win32Text = TryReadWin32ClipboardText();
                if (!string.IsNullOrEmpty(win32Text)) return win32Text;
            }

            string result = "";
            var th = new Thread(delegate()
            {
                try
                {
                    if (textToSet != null)
                    {
                        bool wrote = false;
                        try
                        {
                            var data = new DataObject();
                            data.SetText(textToSet, TextDataFormat.UnicodeText);
                            Clipboard.SetDataObject(data, true, 10, 30);
                            wrote = true;
                        }
                        catch { }
                        if (!wrote) wrote = TryWriteWin32ClipboardText(textToSet);
                        if (wrote) result = textToSet;
                    }
                    else
                    {
                        // Tier 2: WinForms OLE Clipboard with 6 retries (UnicodeText, Text, HTML, FileDrop)
                        for (int attempt = 0; attempt < 6; attempt++)
                        {
                            try
                            {
                                if (Clipboard.ContainsText(TextDataFormat.UnicodeText))
                                {
                                    result = Clipboard.GetText(TextDataFormat.UnicodeText);
                                    if (!string.IsNullOrEmpty(result)) break;
                                }
                                if (Clipboard.ContainsText(TextDataFormat.Text))
                                {
                                    result = Clipboard.GetText(TextDataFormat.Text);
                                    if (!string.IsNullOrEmpty(result)) break;
                                }
                                if (Clipboard.ContainsText(TextDataFormat.Html))
                                {
                                    string stripped = StripHtmlFragment(Clipboard.GetText(TextDataFormat.Html));
                                    if (!string.IsNullOrEmpty(stripped)) { result = stripped; break; }
                                }
                                break;
                            }
                            catch { Thread.Sleep(35); }
                        }
                    }
                }
                catch { }
            });
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
            th.Join(1800);

            // Tier 3: Windows 10/11 Clipboard History (Win+V) — if top clipboard slot is a screenshot/image,
            // seamlessly pull the most recent copied TEXT from Windows Clipboard History instead of saying "empty"!
            if (textToSet == null && string.IsNullOrEmpty(result))
            {
                string histText = TryReadWinRtClipboardHistoryText();
                if (!string.IsNullOrEmpty(histText)) return histText;
            }

            // Tier 4: Copied file paths (CF_HDROP) fallback if user copied a file in Explorer and no text exists
            if (textToSet == null && string.IsNullOrEmpty(result))
            {
                var thDrop = new Thread(delegate()
                {
                    try
                    {
                        if (Clipboard.ContainsFileDropList())
                        {
                            var files = Clipboard.GetFileDropList();
                            if (files != null && files.Count > 0)
                            {
                                var list = new List<string>();
                                for (int i = 0; i < Math.Min(files.Count, 10); i++) list.Add(files[i]);
                                result = string.Join("\n", list);
                            }
                        }
                    }
                    catch { }
                });
                thDrop.SetApartmentState(ApartmentState.STA);
                thDrop.Start();
                thDrop.Join(500);
            }

            return result ?? "";
        }

        private static Dictionary<string, object> RunStaClipboardGetRich()
        {
            string imgB64 = "";
            string imgMime = "image/png";
            int imgW = 0, imgH = 0;

            var th = new Thread(delegate()
            {
                for (int attempt = 0; attempt < 6; attempt++)
                {
                    try
                    {
                        if (Clipboard.ContainsImage())
                        {
                            using (Image img = Clipboard.GetImage())
                            {
                                if (img != null && img.Width > 0 && img.Height > 0)
                                {
                                    imgW = img.Width;
                                    imgH = img.Height;
                                    using (var ms = new MemoryStream())
                                    {
                                        img.Save(ms, ImageFormat.Png);
                                        byte[] bytes = ms.ToArray();
                                        if (bytes.Length > 5 * 1024 * 1024)
                                        {
                                            // Large screenshot -> fast high-quality JPEG so Wi-Fi clipboard sync stays instant!
                                            using (var msJ = new MemoryStream())
                                            {
                                                var jpgCodec = Array.Find(ImageCodecInfo.GetImageEncoders(), c => c.FormatID == ImageFormat.Jpeg.Guid);
                                                if (jpgCodec != null)
                                                {
                                                    using (var ep = new EncoderParameters(1))
                                                    {
                                                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 92L);
                                                        img.Save(msJ, jpgCodec, ep);
                                                    }
                                                }
                                                else
                                                {
                                                    img.Save(msJ, ImageFormat.Jpeg);
                                                }
                                                bytes = msJ.ToArray();
                                                imgMime = "image/jpeg";
                                            }
                                        }
                                        if (bytes.Length > 0 && bytes.Length <= 16 * 1024 * 1024)
                                        {
                                            imgB64 = Convert.ToBase64String(bytes);
                                        }
                                    }
                                }
                            }
                            break;
                        }
                        // Also support Ctrl+C on a single image file in Windows Explorer!
                        if (Clipboard.ContainsFileDropList())
                        {
                            var files = Clipboard.GetFileDropList();
                            if (files != null && files.Count == 1)
                            {
                                string fp = files[0];
                                string ext = Path.GetExtension(fp ?? "").ToLowerInvariant();
                                if ((ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp" || ext == ".bmp") && File.Exists(fp))
                                {
                                    var fi = new FileInfo(fp);
                                    if (fi.Length > 0 && fi.Length <= 14 * 1024 * 1024)
                                    {
                                        byte[] raw = File.ReadAllBytes(fp);
                                        if (ext == ".bmp")
                                        {
                                            using (var msIn = new MemoryStream(raw))
                                            using (var bmp = Image.FromStream(msIn))
                                            using (var msOut = new MemoryStream())
                                            {
                                                imgW = bmp.Width; imgH = bmp.Height;
                                                bmp.Save(msOut, ImageFormat.Png);
                                                imgB64 = Convert.ToBase64String(msOut.ToArray());
                                                imgMime = "image/png";
                                            }
                                        }
                                        else
                                        {
                                            imgB64 = Convert.ToBase64String(raw);
                                            imgMime = ext == ".png" ? "image/png" : (ext == ".webp" ? "image/webp" : "image/jpeg");
                                        }
                                        break;
                                    }
                                }
                            }
                        }
                        break;
                    }
                    catch { Thread.Sleep(35); }
                }
            });
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
            th.Join(2500);

            if (!string.IsNullOrEmpty(imgB64))
            {
                return new Dictionary<string, object> {
                    { "kind", "image" },
                    { "text", "" },
                    { "imageBase64", imgB64 },
                    { "mime", imgMime },
                    { "width", imgW },
                    { "height", imgH }
                };
            }

            string txt = RunStaClipboard(null);
            return new Dictionary<string, object> {
                { "kind", string.IsNullOrEmpty(txt) ? "empty" : "text" },
                { "text", txt ?? "" },
                { "imageBase64", "" },
                { "mime", "" }
            };
        }

        private static bool RunStaClipboardSetImage(string imageBase64)
        {
            if (string.IsNullOrEmpty(imageBase64)) return false;
            byte[] raw;
            try { raw = Convert.FromBase64String(imageBase64); }
            catch { return false; }
            if (raw.Length == 0 || raw.Length > 18 * 1024 * 1024) return false;

            bool ok = false;
            var th = new Thread(delegate()
            {
                try
                {
                    using (var ms = new MemoryStream(raw))
                    using (var src = Image.FromStream(ms))
                    using (var copy = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb))
                    {
                        using (var g = Graphics.FromImage(copy))
                        {
                            g.DrawImage(src, 0, 0, src.Width, src.Height);
                        }
                        for (int attempt = 0; attempt < 8; attempt++)
                        {
                            try
                            {
                                var data = new DataObject();
                                data.SetImage(copy);
                                Clipboard.SetDataObject(data, true, 10, 30);
                                ok = true;
                                break;
                            }
                            catch { Thread.Sleep(35); }
                        }
                    }
                }
                catch { }
            });
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
            th.Join(2500);
            return ok;
        }

        private static bool PasteTextViaClipboard(string text)
        {
            if (string.IsNullOrEmpty(text)) return false;
            string normalized = text.Replace("\r\n", "\n").Replace("\r", "\n").Replace("\n", "\r\n");
            string setOk = RunStaClipboard(normalized);
            if (string.IsNullOrEmpty(setOk))
            {
                // Fallback: safe Unicode typing using Shift+Enter for newlines (NEVER raw Enter!)
                InputController.TypeUnicode(text);
                return true;
            }
            Thread.Sleep(45);
            return InputController.SendKeyCombo("Ctrl+V");
        }

        private static int GetInt(Dictionary<string, object> d, string k, int def)
        {
            object v;
            if (!d.TryGetValue(k, out v) || v == null) return def;
            try { return Convert.ToInt32(v); } catch { return def; }
        }

        private static double? GetOptDouble(Dictionary<string, object> d, string k)
        {
            object v;
            if (!d.TryGetValue(k, out v) || v == null) return null;
            try { return Convert.ToDouble(v); } catch { return null; }
        }

        private static double GetDouble(Dictionary<string, object> d, string k, double def)
        {
            return GetOptDouble(d, k) ?? def;
        }

        private static string GetStr(Dictionary<string, object> d, string k, string def)
        {
            object v;
            if (!d.TryGetValue(k, out v) || v == null) return def;
            return Convert.ToString(v);
        }

        [STAThread]
        public static int Main(string[] args)
        {
            if (args != null && args.Length > 0)
            {
                if (args[0] == "--register-mf-vcam") return VirtualCamBridge.RegisterSystemCameraCli();
                if (args[0] == "--unregister-mf-vcam") return VirtualCamBridge.UnregisterSystemCameraCli();
                if (args[0] == "--check-mf-vcam")
                {
                    Console.WriteLine(Json.Serialize(VirtualCamBridge.CheckDriverInstalled()));
                    return 0;
                }
                if (args[0] == "--dump-standby" && args.Length >= 2)
                {
                    using (var bmp = VirtualCamBridge.RenderStandbyBitmap())
                    {
                        bmp.Save(args[1], System.Drawing.Imaging.ImageFormat.Png);
                    }
                    Console.WriteLine("Saved standby preview: " + args[1]);
                    return 0;
                }
            }

            Console.InputEncoding = new UTF8Encoding(false);
            Console.OutputEncoding = new UTF8Encoding(false);

            try { Native.SetProcessDpiAwareness(2); }
            catch { try { Native.SetProcessDPIAware(); } catch { } }

            var streamer = new ScreenStreamer(Emit);
            var audioStreamer = new AudioLoopbackStreamer(EmitRawLine);
            var vcam = new VirtualCamBridge();
            vcam.WarmEvent();
            var dcWatcher = new DiscordStateWatcher(Emit);
            dcWatcher.Start();
            var hotkeyWatcher = new DiscordHotkeyWatcher(Emit);
            hotkeyWatcher.Start();

            // Prime CPU sample
            TelemetryReader.Sample();
            Emit(new Dictionary<string, object> {
                { "ev", "ready" },
                { "monitors", streamer.GetMonitors() },
                { "desktop", GetCurrentDesktopName() },
                { "interactive", IsInteractiveDefaultDesktop() }
            });

            DateTime lastMemTrimUtc = DateTime.UtcNow;
            string line;
            while ((line = Console.In.ReadLine()) != null)
            {
                // Periodic lightweight memory hygiene every 75s: reclaims WPF UIA COM RCWs & compacts LOH so long multi-hour runs stay ~25-45 MB!
                if ((DateTime.UtcNow - lastMemTrimUtc).TotalSeconds >= 75)
                {
                    lastMemTrimUtc = DateTime.UtcNow;
                    try
                    {
                        GCSettings.LargeObjectHeapCompactionMode = GCLargeObjectHeapCompactionMode.CompactOnce;
                        GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
                        Native.SetProcessWorkingSetSize(Native.GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
                    }
                    catch { }
                }
                if (string.IsNullOrWhiteSpace(line)) continue;
                // Ultra-fast raw camera frame bypass (avoids slow JavaScriptSerializer on 40-120KB JPEG strings!)
                if (line.StartsWith("VCAM:"))
                {
                    vcam.EnqueueJpeg(line.Substring(5));
                    continue;
                }
                Dictionary<string, object> req = null;
                try { req = Json.Deserialize<Dictionary<string, object>>(line); }
                catch { continue; }
                if (req == null) continue;

                string id = GetStr(req, "id", null);
                string cmd = GetStr(req, "cmd", "");
                object payload = null;
                string err = null;

                try
                {
                    switch (cmd)
                    {
                        case "ping":
                            payload = "pong";
                            break;
                        case "trim_memory":
                            try
                            {
                                GCSettings.LargeObjectHeapCompactionMode = GCLargeObjectHeapCompactionMode.CompactOnce;
                                GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, true);
                                GC.WaitForPendingFinalizers();
                                Native.SetProcessWorkingSetSize(Native.GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
                            }
                            catch { }
                            payload = true;
                            break;
                        case "monitors":
                            payload = streamer.GetMonitors();
                            break;
                        case "stream_start":
                            streamer.Start(GetInt(req, "monitor", 0), GetInt(req, "maxWidth", 1280), GetInt(req, "fps", 20), GetInt(req, "quality", 62));
                            payload = true;
                            break;
                        case "stream_config":
                            streamer.Configure(GetInt(req, "monitor", 0), GetInt(req, "maxWidth", 1280), GetInt(req, "fps", 20), GetInt(req, "quality", 62));
                            payload = true;
                            break;
                        case "stream_stop":
                            streamer.Stop();
                            payload = true;
                            break;
                        case "audio_stream_start":
                            audioStreamer.Start();
                            payload = true;
                            break;
                        case "audio_stream_stop":
                            audioStreamer.Stop();
                            payload = true;
                            break;
                        case "screenshot":
                            {
                                int mIdx = GetInt(req, "monitor", 0);
                                var screens = Screen.AllScreens;
                                if (mIdx < 0 || mIdx >= screens.Length) mIdx = 0;
                                Rectangle b = screens[mIdx].Bounds;
                                using (var bmp = new Bitmap(b.Width, b.Height, PixelFormat.Format24bppRgb))
                                using (var g = Graphics.FromImage(bmp))
                                using (var ms = new MemoryStream())
                                {
                                    ScreenStreamer.CaptureRectToGraphics(g, b);
                                    MediaController.SaveJpeg(bmp, ms, 85L);
                                    payload = new Dictionary<string, object> {
                                        { "w", b.Width }, { "h", b.Height },
                                        { "data", "data:image/jpeg;base64," + Convert.ToBase64String(ms.ToArray()) }
                                    };
                                }
                            }
                            break;
                        case "mouse_move":
                            {
                                double? nx = GetOptDouble(req, "nx");
                                double? ny = GetOptDouble(req, "ny");
                                if (nx.HasValue && ny.HasValue) InputController.MoveAbs(GetInt(req, "monitor", 0), nx.Value, ny.Value);
                            }
                            break;
                        case "mouse_rel":
                            InputController.MoveRel(GetInt(req, "dx", 0), GetInt(req, "dy", 0));
                            break;
                        case "mouse_btn":
                            InputController.MouseButton(
                                GetStr(req, "btn", "left"),
                                GetStr(req, "action", "click"),
                                GetInt(req, "monitor", 0),
                                GetOptDouble(req, "nx"),
                                GetOptDouble(req, "ny")
                            );
                            break;
                        case "mouse_scroll":
                            InputController.Scroll(GetInt(req, "dx", 0), GetInt(req, "dy", 0));
                            break;
                        case "key_combo":
                            payload = InputController.SendKeyCombo(GetStr(req, "combo", ""));
                            break;
                        case "discord_watch_keys":
                            hotkeyWatcher.SetKeybinds(
                                GetStr(req, "mute", ""),
                                GetStr(req, "deafen", ""),
                                GetStr(req, "disconnect", "")
                            );
                            payload = true;
                            break;
                        case "discord_toggle":
                            {
                                string act = GetStr(req, "action", "mute");
                                string combo = GetStr(req, "combo", "");
                                payload = dcWatcher.SendSilentToggle(act, combo);
                            }
                            break;
                        case "type_text":
                            {
                                string txt = GetStr(req, "text", "");
                                if (txt.IndexOf('\n') >= 0 || txt.IndexOf('\r') >= 0)
                                    payload = PasteTextViaClipboard(txt);
                                else
                                {
                                    InputController.TypeUnicode(txt);
                                    payload = true;
                                }
                            }
                            break;
                        case "paste_text":
                            payload = PasteTextViaClipboard(GetStr(req, "text", ""));
                            break;
                        case "audio_get":
                            {
                                string tgt = GetStr(req, "target", "all");
                                payload = tgt.Equals("spotify", StringComparison.OrdinalIgnoreCase)
                                    ? CoreAudio.GetAppAudio("Spotify")
                                    : CoreAudio.GetState();
                            }
                            break;
                        case "audio_set":
                            {
                                string tgt = GetStr(req, "target", "all");
                                int vol = GetInt(req, "volume", 50);
                                payload = tgt.Equals("spotify", StringComparison.OrdinalIgnoreCase)
                                    ? CoreAudio.SetAppVolume("Spotify", vol)
                                    : CoreAudio.SetVolume(vol);
                            }
                            break;
                        case "audio_mute":
                            {
                                string tgt = GetStr(req, "target", "all");
                                object mv;
                                bool? mBool = null;
                                if (req.TryGetValue("muted", out mv) && mv != null) mBool = Convert.ToBoolean(mv);
                                payload = tgt.Equals("spotify", StringComparison.OrdinalIgnoreCase)
                                    ? CoreAudio.SetAppMute("Spotify", mBool)
                                    : CoreAudio.SetMute(mBool);
                            }
                            break;
                        case "media_get":
                            {
                                string tgt = GetStr(req, "target", "all");
                                object ia;
                                bool includeArt = true;
                                if (req.TryGetValue("includeArt", out ia) && ia != null) includeArt = Convert.ToBoolean(ia);
                                payload = MediaController.GetNowPlaying(includeArt, tgt);
                            }
                            break;
                        case "media_ctrl":
                            payload = MediaController.Control(GetStr(req, "action", "play_pause"), GetStr(req, "target", "all"));
                            break;
                        case "media_seek":
                            payload = MediaController.Seek(GetDouble(req, "positionSec", 0.0), GetStr(req, "target", "all"));
                            break;
                        case "vcam_frame":
                            vcam.EnqueueJpeg(GetStr(req, "d", ""));
                            break;
                        case "vcam_stop":
                            vcam.StopBroadcast();
                            payload = true;
                            break;
                        case "vcam_transform":
                            {
                                object mv;
                                bool mirrorVal = req.TryGetValue("mirror", out mv) && mv != null && Convert.ToBoolean(mv);
                                vcam.SetTransform(mirrorVal, GetInt(req, "rotate", 0));
                                payload = true;
                            }
                            break;
                        case "vcam_status":
                            payload = vcam.GetStatus();
                            break;
                        case "telemetry":
                            {
                                string tgt = GetStr(req, "target", "all");
                                var t = TelemetryReader.Sample();
                                object dcObj;
                                if (t.TryGetValue("discord", out dcObj) && dcObj is Dictionary<string, object>)
                                {
                                    dcWatcher.ApplyTo((Dictionary<string, object>)dcObj);
                                }
                                var masterAudio = CoreAudio.GetState();
                                var spotifyAudio = CoreAudio.GetAppAudio("Spotify");
                                t["audio"] = tgt.Equals("spotify", StringComparison.OrdinalIgnoreCase) ? spotifyAudio : masterAudio;
                                t["audioMaster"] = masterAudio;
                                t["audioSpotify"] = spotifyAudio;
                                t["media"] = MediaController.GetNowPlaying(true, tgt);
                                t["vcam"] = vcam.GetStatus();
                                payload = t;
                            }
                            break;
                        case "desktop_info":
                            payload = new Dictionary<string, object> {
                                { "desktop", GetCurrentDesktopName() },
                                { "interactive", IsInteractiveDefaultDesktop() }
                            };
                            break;
                        case "save_file_dialog":
                            if (id != null)
                            {
                                RunStaSaveFileDialogAsync(
                                    id,
                                    GetStr(req, "title", "Save Phone Screenshot As — Knit"),
                                    GetStr(req, "initialDir", ""),
                                    GetStr(req, "defaultName", "Knit_Phone_Screenshot.png")
                                );
                                id = null; // Response is emitted asynchronously from the STA thread so main loop never blocks!
                            }
                            break;
                        case "pick_files_dialog":
                            if (id != null)
                            {
                                RunStaPickFilesDialogAsync(
                                    id,
                                    GetStr(req, "title", "Select Files to Send to Phone — Knit"),
                                    GetStr(req, "initialDir", "")
                                );
                                id = null;
                            }
                            break;
                        case "pick_folder_dialog":
                            if (id != null)
                            {
                                RunStaPickFolderDialogAsync(
                                    id,
                                    GetStr(req, "title", "Choose Destination Folder — Knit"),
                                    GetStr(req, "initialDir", "")
                                );
                                id = null;
                            }
                            break;
                        case "clipboard_get":
                            payload = RunStaClipboard(null);
                            break;
                        case "clipboard_set":
                            payload = RunStaClipboard(GetStr(req, "text", ""));
                            break;
                        case "clipboard_get_rich":
                            payload = RunStaClipboardGetRich();
                            break;
                        case "clipboard_set_image":
                            payload = RunStaClipboardSetImage(GetStr(req, "imageBase64", ""));
                            break;
                        case "open_ai":
                            payload = TelemetryReader.FocusOrOpenAi(GetStr(req, "provider", ""), GetStr(req, "url", ""));
                            break;
                        case "ai_scan_prompts":
                            payload = AiPromptController.ScanPrompts();
                            break;
                        case "ai_act_prompt":
                            {
                                object subObj;
                                bool submitAfter = true;
                                if (req.TryGetValue("submitAfter", out subObj) && subObj != null) submitAfter = Convert.ToBoolean(subObj);
                                object lastObj;
                                bool isLastQuestion = true;
                                if (req.TryGetValue("isLastQuestion", out lastObj) && lastObj != null) isLastQuestion = Convert.ToBoolean(lastObj);
                                object focObj;
                                bool focusOnly = false;
                                if (req.TryGetValue("focusOnly", out focObj) && focObj != null) focusOnly = Convert.ToBoolean(focObj);
                                payload = AiPromptController.ActOnPrompt(
                                    GetStr(req, "provider", "antigravity"),
                                    GetStr(req, "buttonLabel", ""),
                                    GetStr(req, "optionText", ""),
                                    submitAfter,
                                    isLastQuestion,
                                    GetStr(req, "customReply", ""),
                                    focusOnly
                                );
                            }
                            break;
                        case "sys_action":
                            {
                                string act = GetStr(req, "action", "");
                                if (act == "lock") Native.LockWorkStation();
                                else if (act == "sleep_display") Native.SendMessage(new IntPtr(0xFFFF), 0x0112, new IntPtr(0xF170), new IntPtr(2));
                                payload = true;
                            }
                            break;
                        case "startup_get":
                            payload = StartupManager.GetState();
                            break;
                        case "startup_set":
                            {
                                object enObj;
                                bool en = false;
                                if (req.TryGetValue("enabled", out enObj) && enObj != null) en = Convert.ToBoolean(enObj);
                                payload = StartupManager.SetEnabled(en, GetStr(req, "exePath", ""));
                            }
                            break;
                        case "exit":
                            hotkeyWatcher.Stop();
                            dcWatcher.Stop();
                            audioStreamer.Stop();
                            streamer.Stop();
                            vcam.Dispose();
                            HardwareSensorReader.Shutdown();
                            return 0;
                    }
                }
                catch (Exception ex)
                {
                    err = ex.Message;
                }

                if (id != null)
                {
                    var resp = new Dictionary<string, object> { { "id", id } };
                    if (err != null) resp["err"] = err;
                    else resp["ok"] = payload;
                    Emit(resp);
                }
            }
            hotkeyWatcher.Stop();
            dcWatcher.Stop();
            audioStreamer.Stop();
            streamer.Stop();
            vcam.Dispose();
            HardwareSensorReader.Shutdown();
            return 0;
        }
    }

    // ==================== WINDOWS AUTO-STARTUP REGISTRY MANAGER ====================
    internal static class StartupManager
    {
        private const string RunSubkey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ApprovedSubkey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
        private const string ValueName = "Knit";

        private static bool IsStartupApproved(RegistryHive hive)
        {
            try
            {
                using (var baseKey = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
                using (var k = baseKey.OpenSubKey(ApprovedSubkey, false))
                {
                    if (k == null) return true;
                    byte[] raw = k.GetValue(ValueName) as byte[];
                    if (raw == null || raw.Length == 0) return true;
                    // Windows stores 0x02 or 0x06 when enabled, 0x03 or 0x07 when disabled in Task Manager
                    return raw[0] == 0x02 || raw[0] == 0x06 || raw[0] == 0x00;
                }
            }
            catch { return true; }
        }

        private static bool HasRunValue(RegistryHive hive, out string val)
        {
            val = "";
            try
            {
                using (var baseKey = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
                using (var k = baseKey.OpenSubKey(RunSubkey, false))
                {
                    if (k == null) return false;
                    object v = k.GetValue(ValueName);
                    if (v == null) return false;
                    val = Convert.ToString(v) ?? "";
                    return !string.IsNullOrWhiteSpace(val);
                }
            }
            catch { return false; }
        }

        private static string ResolveKnitExePath(string preferred)
        {
            if (!string.IsNullOrWhiteSpace(preferred) && File.Exists(preferred)) return preferred;
            try
            {
                string wbDir = Path.GetDirectoryName(typeof(Program).Assembly.Location) ?? "";
                string parent = Directory.GetParent(wbDir) != null ? Directory.GetParent(wbDir).FullName : wbDir;
                string cand1 = Path.Combine(parent, "Knit.exe");
                if (File.Exists(cand1)) return cand1;
                string cand2 = Path.Combine(wbDir, "Knit.exe");
                if (File.Exists(cand2)) return cand2;
            }
            catch { }
            string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Knit", "Knit.exe");
            if (File.Exists(pf)) return pf;
            string local = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Knit", "Knit.exe");
            if (File.Exists(local)) return local;
            return pf;
        }

        public static Dictionary<string, object> GetState()
        {
            string cuVal, lmVal;
            bool hasCu = HasRunValue(RegistryHive.CurrentUser, out cuVal);
            bool hasLm = HasRunValue(RegistryHive.LocalMachine, out lmVal);
            bool cuActive = hasCu && IsStartupApproved(RegistryHive.CurrentUser);
            bool lmActive = hasLm && IsStartupApproved(RegistryHive.LocalMachine);
            return new Dictionary<string, object> {
                { "ok", true },
                { "enabled", cuActive || lmActive },
                { "hkcu", cuActive },
                { "hklm", lmActive },
                { "command", !string.IsNullOrEmpty(cuVal) ? cuVal : lmVal }
            };
        }

        private static void EnsureCuApprovedEnabled()
        {
            try
            {
                using (var baseKey = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
                using (var k = baseKey.OpenSubKey(ApprovedSubkey, true))
                {
                    if (k != null && k.GetValue(ValueName) != null)
                    {
                        byte[] enabledBytes = new byte[12];
                        enabledBytes[0] = 0x02;
                        k.SetValue(ValueName, enabledBytes, RegistryValueKind.Binary);
                    }
                }
            }
            catch { }
        }

        private static bool TryDeleteLegacyHklm()
        {
            string dummy;
            if (!HasRunValue(RegistryHive.LocalMachine, out dummy)) return true;
            try
            {
                using (var baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                using (var k = baseKey.OpenSubKey(RunSubkey, true))
                {
                    if (k != null) k.DeleteValue(ValueName, false);
                }
                if (!HasRunValue(RegistryHive.LocalMachine, out dummy)) return true;
            }
            catch { }
            // Fallback for pre-upgrade HKLM entry: run elevated reg.exe delete once
            if (Environment.GetEnvironmentVariable("KNIT_NO_ELEVATE") == "1") return false;
            try
            {
                var psi = new ProcessStartInfo("reg.exe", "delete \"HKLM\\" + RunSubkey + "\" /v \"" + ValueName + "\" /f")
                {
                    Verb = "runas",
                    UseShellExecute = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (var p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(10000);
                }
            }
            catch { }
            return !HasRunValue(RegistryHive.LocalMachine, out dummy);
        }

        public static Dictionary<string, object> SetEnabled(bool enable, string preferredExePath)
        {
            string err = "";
            try
            {
                if (enable)
                {
                    string exe = ResolveKnitExePath(preferredExePath);
                    using (var baseKey = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
                    using (var k = baseKey.CreateSubKey(RunSubkey))
                    {
                        if (k != null) k.SetValue(ValueName, "\"" + exe + "\" --silent", RegistryValueKind.String);
                    }
                    EnsureCuApprovedEnabled();
                }
                else
                {
                    using (var baseKey = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
                    using (var k = baseKey.OpenSubKey(RunSubkey, true))
                    {
                        if (k != null) k.DeleteValue(ValueName, false);
                    }
                    if (!TryDeleteLegacyHklm())
                    {
                        err = "Administrator approval is required to remove the legacy system-wide startup entry.";
                    }
                }
            }
            catch (Exception ex)
            {
                err = ex.Message;
            }

            var st = GetState();
            if (!string.IsNullOrEmpty(err))
            {
                st["ok"] = false;
                st["error"] = err;
            }
            return st;
        }
    }
}
