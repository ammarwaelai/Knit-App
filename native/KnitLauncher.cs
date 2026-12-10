using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Management;
using System.Net;
using System.Reflection;
using System.Runtime;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Knit")]
[assembly: AssemblyDescription("Knit v1.0.1 Beta — Smart PC & Phone Control Suite")]
[assembly: AssemblyProduct("Knit")]
[assembly: AssemblyCompany("Ammar Wael")]
[assembly: AssemblyCopyright("Copyright (c) Ammar Wael — Made In Egypt")]
[assembly: AssemblyVersion("1.0.1.0")]
[assembly: AssemblyFileVersion("1.0.1.0")]
[assembly: AssemblyInformationalVersion("Knit v1.0.1 Beta")]

namespace KnitDesktopApp
{
    internal static class NativeWin32
    {
        public const uint WM_SETICON = 0x0080;
        public const int ICON_SMALL = 0;
        public const int ICON_BIG = 1;
        public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        public const int DWMWA_CAPTION_COLOR = 35;
        public const int DWMWA_BORDER_COLOR = 34;
        public const int HWND_BROADCAST = 0xFFFF;
        public const uint IMAGE_ICON = 1;
        public const uint LR_LOADFROMFILE = 0x00000010;
        public const uint LR_DEFAULTCOLOR = 0x00000000;

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern int SetCurrentProcessExplicitAppUserModelID(string AppID);

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern uint RegisterWindowMessage(string lpString);

        [DllImport("user32.dll")]
        public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr LoadImage(IntPtr hInst, string lpszName, uint uType, int cxDesired, int cyDesired, uint fuLoad);

        [DllImport("user32.dll", EntryPoint = "LoadImageW", SetLastError = true)]
        public static extern IntPtr LoadImageById(IntPtr hInst, IntPtr lpszName, uint uType, int cxDesired, int cyDesired, uint fuLoad);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool DestroyIcon(IntPtr hIcon);

        [DllImport("kernel32.dll")]
        public static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

        public static void TrimProcessMemory()
        {
            try
            {
                GCSettings.LargeObjectHeapCompactionMode = GCLargeObjectHeapCompactionMode.CompactOnce;
                GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
                SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
            }
            catch { }
        }

        public static void ApplyDarkTitlebar(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return;
            try
            {
                int dark = 1;
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
                // Obsidian titlebar #0F0C0D (COLORREF is 0x00BBGGRR)
                int captionColor = 0x000D0C0F;
                DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ref captionColor, sizeof(int));
                // Subtle crimson-tinted dark border
                int borderColor = 0x00261F2E;
                DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref borderColor, sizeof(int));
            }
            catch { }
        }

        private static IntPtr _cachedBigIcon = IntPtr.Zero;
        private static IntPtr _cachedSmallIcon = IntPtr.Zero;

        public static void ApplyCrispDpiIcons(Form form, string appDir)
        {
            if (form == null || !form.IsHandleCreated) return;
            try
            {
                if (_cachedBigIcon == IntPtr.Zero || _cachedSmallIcon == IntPtr.Zero)
                {
                    int dpi = 96;
                    try { dpi = (int)GetDpiForWindow(form.Handle); } catch { }
                    if (dpi < 96) dpi = 96;

                    // Request exact native HiDPI icon sizes for Windows 11 Taskbar (48-64px) & Titlebar (16-32px)!
                    int bigSize = Math.Max(48, (int)Math.Round(48.0 * dpi / 96.0));
                    if (bigSize > 128) bigSize = 128;
                    int smallSize = Math.Max(16, (int)Math.Round(16.0 * dpi / 96.0));

                    string icoPath = Path.Combine(appDir, "public", "favicon.ico");
                    IntPtr hMod = GetModuleHandle(null);
                    if (hMod != IntPtr.Zero)
                    {
                        if (_cachedBigIcon == IntPtr.Zero)
                            _cachedBigIcon = LoadImageById(hMod, (IntPtr)32512, IMAGE_ICON, bigSize, bigSize, LR_DEFAULTCOLOR);
                        if (_cachedSmallIcon == IntPtr.Zero)
                            _cachedSmallIcon = LoadImageById(hMod, (IntPtr)32512, IMAGE_ICON, smallSize, smallSize, LR_DEFAULTCOLOR);
                    }
                    if (_cachedBigIcon == IntPtr.Zero && File.Exists(icoPath))
                        _cachedBigIcon = LoadImage(IntPtr.Zero, icoPath, IMAGE_ICON, bigSize, bigSize, LR_LOADFROMFILE | LR_DEFAULTCOLOR);
                    if (_cachedSmallIcon == IntPtr.Zero && File.Exists(icoPath))
                        _cachedSmallIcon = LoadImage(IntPtr.Zero, icoPath, IMAGE_ICON, smallSize, smallSize, LR_LOADFROMFILE | LR_DEFAULTCOLOR);
                }

                if (_cachedBigIcon != IntPtr.Zero)
                    SendMessage(form.Handle, WM_SETICON, (IntPtr)ICON_BIG, _cachedBigIcon);
                if (_cachedSmallIcon != IntPtr.Zero)
                    SendMessage(form.Handle, WM_SETICON, (IntPtr)ICON_SMALL, _cachedSmallIcon);
            }
            catch { }
        }

        public static Icon LoadSharpTrayIcon(string appDir)
        {
            try
            {
                IntPtr hMod = GetModuleHandle(null);
                if (hMod != IntPtr.Zero)
                {
                    IntPtr hIco = LoadImageById(hMod, (IntPtr)32512, IMAGE_ICON, 32, 32, LR_DEFAULTCOLOR);
                    if (hIco != IntPtr.Zero)
                    {
                        try { return (Icon)Icon.FromHandle(hIco).Clone(); }
                        finally { DestroyIcon(hIco); }
                    }
                }
            }
            catch { }
            try
            {
                string icoPath = Path.Combine(appDir, "public", "favicon.ico");
                if (File.Exists(icoPath)) return new Icon(icoPath, 32, 32);
            }
            catch { }
            try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            return SystemIcons.Application;
        }
    }

    internal static class WebViewEnvCache
    {
        private static readonly object _lock = new object();
        private static Task<CoreWebView2Environment> _sharedEnvTask;

        // Ultra-lean Chromium flags: cap renderer count, disk/media caches, V8 JS heap (128 MB), and disable unused Edge features
        private const string LeanBrowserArgs =
            "--autoplay-policy=no-user-gesture-required " +
            "--renderer-process-limit=1 " +
            "--disk-cache-size=16777216 " +
            "--media-cache-size=8388608 " +
            "--js-flags=--max-old-space-size=128 " +
            "--disable-features=msWebOOUI,msPdfOOUI,Translate,OptimizationHints";

        public static Task<CoreWebView2Environment> GetAsync(string wvDataDir)
        {
            lock (_lock)
            {
                if (_sharedEnvTask != null && !_sharedEnvTask.IsFaulted && !_sharedEnvTask.IsCanceled)
                    return _sharedEnvTask;

                Directory.CreateDirectory(wvDataDir);
                var opts = new CoreWebView2EnvironmentOptions(LeanBrowserArgs);
                _sharedEnvTask = CoreWebView2Environment.CreateAsync(null, wvDataDir, opts);
                return _sharedEnvTask;
            }
        }

        public static void Reset()
        {
            lock (_lock)
            {
                _sharedEnvTask = null;
            }
        }

        public static void KillOrphanedKnitWebViews()
        {
            try
            {
                if (Process.GetProcessesByName("msedgewebview2").Length == 0) return;
                int myPid = Process.GetCurrentProcess().Id;
                using (var searcher = new ManagementObjectSearcher("SELECT ProcessId, ParentProcessId, CommandLine FROM Win32_Process WHERE Name = 'msedgewebview2.exe'"))
                using (var results = searcher.Get())
                {
                    foreach (ManagementObject mo in results)
                    {
                        try
                        {
                            string cmd = Convert.ToString(mo["CommandLine"]) ?? "";
                            if (cmd.IndexOf("--webview-exe-name=Knit.exe", StringComparison.OrdinalIgnoreCase) < 0
                                && cmd.IndexOf(@"\Knit\WebView2Data", StringComparison.OrdinalIgnoreCase) < 0)
                                continue;
                            int parentPid = Convert.ToInt32(mo["ParentProcessId"]);
                            if (parentPid == myPid) continue;
                            int pid = Convert.ToInt32(mo["ProcessId"]);
                            using (var proc = Process.GetProcessById(pid))
                            {
                                proc.Kill();
                                try { proc.WaitForExit(400); } catch { }
                            }
                        }
                        catch { }
                    }
                }
            }
            catch { }
        }
    }

    internal sealed class KnitPopoutForm : Form
    {
        private readonly WebView2 _webView;
        private readonly string _url;
        private readonly string _appDir;
        private string _wvDataDir;

        public KnitPopoutForm(string title, string url, string appDir, string wvDataDir, bool topMost = false, int width = 960, int height = 560, int minW = 420, int minH = 260)
        {
            _url = url;
            _appDir = appDir;
            _wvDataDir = wvDataDir;

            Text = title;
            BackColor = Color.FromArgb(11, 9, 10);
            TopMost = topMost;
            ClientSize = new Size(width, height);
            MinimumSize = new Size(minW, minH);
            if (topMost)
            {
                StartPosition = FormStartPosition.Manual;
                try
                {
                    var wa = Screen.PrimaryScreen.WorkingArea;
                    int x = Math.Max(wa.Left + 16, wa.Right - Width - 28);
                    int y = Math.Max(wa.Top + 20, wa.Top + (wa.Height - Height) / 2);
                    Location = new Point(x, y);
                }
                catch { StartPosition = FormStartPosition.CenterScreen; }
            }
            else
            {
                StartPosition = FormStartPosition.CenterScreen;
            }
            try
            {
                string icoPath = Path.Combine(appDir, "public", "favicon.ico");
                if (File.Exists(icoPath)) Icon = new Icon(icoPath, 64, 64);
            }
            catch { }

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(255, 11, 9, 10)
            };
            Controls.Add(_webView);

            HandleCreated += delegate
            {
                NativeWin32.ApplyDarkTitlebar(Handle);
                NativeWin32.ApplyCrispDpiIcons(this, _appDir);
            };
            Load += async delegate { await InitAsync(); };
        }

        private async Task InitAsync()
        {
            try
            {
                var env = await WebViewEnvCache.GetAsync(_wvDataDir);
                await _webView.EnsureCoreWebView2Async(env);
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _webView.CoreWebView2.Settings.IsZoomControlEnabled = false;
                _webView.CoreWebView2.Settings.AreDevToolsEnabled = false;
                _webView.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = false;
                try { _webView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low; } catch { }
                _webView.CoreWebView2.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs args)
                {
                    if (args.Uri != null && (args.Uri.StartsWith("http://127.0.0.1:7777") || args.Uri.StartsWith("http://localhost:7777")))
                    {
                        args.State = CoreWebView2PermissionState.Allow;
                    }
                };
                _webView.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
                {
                    string u = args.Uri ?? "";
                    bool isLocalKnit = u.StartsWith("http://localhost:7777", StringComparison.OrdinalIgnoreCase)
                        || u.StartsWith("http://127.0.0.1:7777", StringComparison.OrdinalIgnoreCase)
                        || u.StartsWith("about:", StringComparison.OrdinalIgnoreCase);
                    if (!isLocalKnit)
                    {
                        args.Cancel = true;
                        if (u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                        {
                            try { Process.Start(new ProcessStartInfo(u) { UseShellExecute = true }); } catch { }
                        }
                    }
                };
                _webView.CoreWebView2.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e)
                {
                    try
                    {
                        string src = _webView.CoreWebView2.Source ?? "";
                        if (!src.StartsWith("http://localhost:7777", StringComparison.OrdinalIgnoreCase)
                            && !src.StartsWith("http://127.0.0.1:7777", StringComparison.OrdinalIgnoreCase))
                            return;
                        string msg = e.TryGetWebMessageAsString() ?? "";
                        if (msg.Contains("\"topmost\""))
                        {
                            bool v = msg.Contains("true");
                            BeginInvoke((Action)delegate { TopMost = v; });
                        }
                        else if (msg.Contains("\"resize\""))
                        {
                            int w = ExtractIntField(msg, "\"w\":", ClientSize.Width);
                            int h = ExtractIntField(msg, "\"h\":", ClientSize.Height);
                            if (w >= 240 && w <= 1100 && h >= 220 && h <= 950)
                            {
                                BeginInvoke((Action)delegate { ClientSize = new Size(w, h); });
                            }
                        }
                    }
                    catch { }
                };
                _webView.CoreWebView2.Navigate(_url);
            }
            catch { }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            try
            {
                if (_webView != null && !_webView.IsDisposed)
                {
                    _webView.Dispose();
                }
            }
            catch { }
            base.OnFormClosed(e);
            NativeWin32.TrimProcessMemory();
        }

        private static int ExtractIntField(string json, string key, int fallback)
        {
            int idx = json.IndexOf(key, StringComparison.OrdinalIgnoreCase);
            if (idx < 0) return fallback;
            idx += key.Length;
            while (idx < json.Length && (json[idx] == ' ' || json[idx] == '\t')) idx++;
            int end = idx;
            while (end < json.Length && char.IsDigit(json[end])) end++;
            int parsed;
            return (end > idx && int.TryParse(json.Substring(idx, end - idx), out parsed)) ? parsed : fallback;
        }
    }

    internal sealed class KnitMainForm : Form
    {
        private readonly string _appDir;
        private string _wvDataDir;
        private readonly uint _showMsgId;
        private readonly WebView2 _webView;
        private readonly Panel _splashPanel;
        private readonly Label _splashStatus;
        private KnitPopoutForm _phoneFloatForm;
        private readonly System.Windows.Forms.Timer _suspendTimer;
        private bool _initialized = false;
        private bool _hostHiddenNotified = false;
        public bool ForceQuit = false;

        public KnitMainForm(string appDir, string wvDataDir, uint showMsgId)
        {
            _appDir = appDir;
            _wvDataDir = wvDataDir;
            _showMsgId = showMsgId;

            Text = "Knit — Smart PC ↔ Phone Control Suite";
            BackColor = Color.FromArgb(11, 9, 10);
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(1280, 820);
            MinimumSize = new Size(920, 620);

            try
            {
                string icoPath = Path.Combine(appDir, "public", "favicon.ico");
                if (File.Exists(icoPath)) Icon = new Icon(icoPath, 64, 64);
                else Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            // Native standalone WebView2 canvas (ZERO external browser!)
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(255, 11, 9, 10),
                Visible = false
            };

            // Instant obsidian dark Sumi-e loading splash (zero white flash!)
            _splashPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(11, 9, 10)
            };
            var titleLbl = new Label
            {
                Text = "Knit",
                ForeColor = Color.FromArgb(247, 241, 230),
                Font = new Font("Segoe UI", 28f, FontStyle.Bold),
                AutoSize = false,
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Top,
                Height = 64
            };
            var verLbl = new Label
            {
                Text = "KNIT v1.0.1 BETA",
                ForeColor = Color.FromArgb(232, 62, 72),
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                AutoSize = false,
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Top,
                Height = 28
            };
            _splashStatus = new Label
            {
                Text = Program.IsEngineReady ? "Opening Knit..." : "Starting Knit engine...",
                ForeColor = Color.FromArgb(170, 162, 152),
                Font = new Font("Segoe UI", 10.5f, FontStyle.Regular),
                AutoSize = false,
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Top,
                Height = 36
            };
            var centerBox = new Panel
            {
                Width = 360,
                Height = 140,
                BackColor = Color.Transparent
            };
            centerBox.Controls.Add(_splashStatus);
            centerBox.Controls.Add(verLbl);
            centerBox.Controls.Add(titleLbl);
            _splashPanel.Controls.Add(centerBox);
            _splashPanel.Resize += delegate
            {
                centerBox.Left = (_splashPanel.ClientSize.Width - centerBox.Width) / 2;
                centerBox.Top = (_splashPanel.ClientSize.Height - centerBox.Height) / 2;
            };

            Controls.Add(_webView);
            Controls.Add(_splashPanel);

            HandleCreated += delegate
            {
                NativeWin32.ApplyDarkTitlebar(Handle);
                NativeWin32.ApplyCrispDpiIcons(this, _appDir);
            };

            _suspendTimer = new System.Windows.Forms.Timer { Interval = 4500 };
            _suspendTimer.Tick += async delegate
            {
                _suspendTimer.Stop();
                await TrySuspendWebViewIfHiddenAsync();
            };

            Resize += delegate
            {
                if (WindowState == FormWindowState.Minimized)
                {
                    EnterLowMemoryMode(true);
                }
                else if (Visible)
                {
                    ExitLowMemoryMode();
                }
            };

            Deactivate += delegate
            {
                // Even when Knit stays open behind games/apps for hours, switch Chromium renderer to Low memory target!
                SetWebViewMemoryTarget(CoreWebView2MemoryUsageTargetLevel.Low);
            };

            Activated += delegate
            {
                if (Visible && WindowState != FormWindowState.Minimized)
                {
                    ExitLowMemoryMode();
                }
            };

            Load += async delegate { await InitializeWebViewAndLoadAsync(); };
        }

        private void SetWebViewMemoryTarget(CoreWebView2MemoryUsageTargetLevel level)
        {
            try
            {
                if (_webView != null && !_webView.IsDisposed && _webView.CoreWebView2 != null)
                {
                    _webView.CoreWebView2.MemoryUsageTargetLevel = level;
                }
            }
            catch { }
        }

        private void EnterLowMemoryMode(bool scheduleSuspend)
        {
            SetWebViewMemoryTarget(CoreWebView2MemoryUsageTargetLevel.Low);
            if (!_hostHiddenNotified)
            {
                _hostHiddenNotified = true;
                try
                {
                    if (_webView != null && !_webView.IsDisposed && _webView.CoreWebView2 != null && !_webView.CoreWebView2.IsSuspended)
                    {
                        _webView.CoreWebView2.ExecuteScriptAsync("try{window.__knitOnHostHidden&&window.__knitOnHostHidden();}catch(e){}");
                    }
                }
                catch { }
            }
            if (scheduleSuspend)
            {
                _suspendTimer.Stop();
                _suspendTimer.Start();
            }
        }

        private void ExitLowMemoryMode()
        {
            _suspendTimer.Stop();
            try
            {
                if (_webView != null && !_webView.IsDisposed && _webView.CoreWebView2 != null)
                {
                    var core = _webView.CoreWebView2;
                    if (core.IsSuspended)
                    {
                        try { core.Resume(); } catch { }
                    }
                    core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal;
                    if (_hostHiddenNotified)
                    {
                        _hostHiddenNotified = false;
                        core.ExecuteScriptAsync("try{window.__knitOnHostShown&&window.__knitOnHostShown();}catch(e){}");
                    }
                }
            }
            catch { }
        }

        private async Task TrySuspendWebViewIfHiddenAsync()
        {
            try
            {
                if (IsDisposed) return;
                bool isHiddenOrMin = !Visible || WindowState == FormWindowState.Minimized;
                if (!isHiddenOrMin) return;
                if (_webView == null || _webView.IsDisposed || _webView.CoreWebView2 == null) return;
                var core = _webView.CoreWebView2;
                core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
                if (!core.IsSuspended)
                {
                    await core.TrySuspendAsync();
                }
                NativeWin32.TrimProcessMemory();
            }
            catch { }
        }

        public void ShowAndFocus()
        {
            if (!_initialized && _splashStatus != null)
            {
                _splashStatus.Text = Program.IsEngineReady ? "Opening Knit..." : "Starting Knit engine...";
            }
            if (!Visible) Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            ExitLowMemoryMode();
            Activate();
            NativeWin32.SetForegroundWindow(Handle);
            NativeWin32.ApplyCrispDpiIcons(this, _appDir);
        }

        public void ReloadUi()
        {
            try
            {
                if (_webView != null && _webView.CoreWebView2 != null)
                {
                    _webView.CoreWebView2.Navigate(Program.GetLocalAuthUrl("http://localhost:7777"));
                }
            }
            catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!ForceQuit && e.CloseReason == CloseReason.UserClosing)
            {
                // Minimize cleanly to tray & suspend WebView2 renderer (drops RAM to ~20-35 MB) while Node + WinBridge keep serving the phone!
                e.Cancel = true;
                Hide();
                EnterLowMemoryMode(true);
                return;
            }
            _suspendTimer.Stop();
            _suspendTimer.Dispose();
            base.OnFormClosing(e);
        }

        protected override void WndProc(ref Message m)
        {
            if (_showMsgId != 0 && m.Msg == (int)_showMsgId)
            {
                ShowAndFocus();
                return;
            }
            base.WndProc(ref m);
        }

        private async Task WaitForLocalServerAsync()
        {
            await Task.Run(delegate
            {
                for (int i = 0; i < 60; i++)
                {
                    try
                    {
                        var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:7777/api/auth/status");
                        req.Timeout = 350;
                        using (var resp = req.GetResponse()) { return; }
                    }
                    catch { Thread.Sleep(150); }
                }
            });
        }

        private async Task InitializeWebViewAndLoadAsync()
        {
            if (_initialized) return;
            _initialized = true;

            try
            {
                // Proactively clear any orphaned Knit msedgewebview2.exe left by a previous upgrade/crash (prevents 0x800700AA!)
                await Task.Run(delegate { WebViewEnvCache.KillOrphanedKnitWebViews(); });
                Exception firstErr = null;
                try
                {
                    var env = await WebViewEnvCache.GetAsync(_wvDataDir);
                    await _webView.EnsureCoreWebView2Async(env);
                }
                catch (WebView2RuntimeNotFoundException) { throw; }
                catch (Exception ex1) { firstErr = ex1; }

                if (firstErr != null)
                {
                    WebViewEnvCache.Reset();
                    await Task.Run(delegate { WebViewEnvCache.KillOrphanedKnitWebViews(); });
                    await Task.Delay(400);
                    Exception secondErr = null;
                    try
                    {
                        var envRetry = await WebViewEnvCache.GetAsync(_wvDataDir);
                        await _webView.EnsureCoreWebView2Async(envRetry);
                    }
                    catch (Exception ex2) { secondErr = ex2; }

                    if (secondErr != null)
                    {
                        WebViewEnvCache.Reset();
                        string fallbackDir = Path.Combine(_wvDataDir, "S_" + Process.GetCurrentProcess().Id);
                        _wvDataDir = fallbackDir;
                        var envFallback = await WebViewEnvCache.GetAsync(fallbackDir);
                        await _webView.EnsureCoreWebView2Async(envFallback);
                    }
                }

                var core = _webView.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;

                // Automatically allow camera/clipboard permissions for our own local Knit engine
                core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs args)
                {
                    if (args.Uri != null && (args.Uri.StartsWith("http://127.0.0.1:7777") || args.Uri.StartsWith("http://localhost:7777")))
                    {
                        args.State = CoreWebView2PermissionState.Allow;
                    }
                };

                // Lock embedded WebView2 strictly to local Knit engine; open external http(s) links in default browser!
                core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
                {
                    string u = args.Uri ?? "";
                    bool isLocalKnit = u.StartsWith("http://localhost:7777", StringComparison.OrdinalIgnoreCase)
                        || u.StartsWith("http://127.0.0.1:7777", StringComparison.OrdinalIgnoreCase)
                        || u.StartsWith("about:", StringComparison.OrdinalIgnoreCase);
                    if (!isLocalKnit)
                    {
                        args.Cancel = true;
                        if (u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                        {
                            try { Process.Start(new ProcessStartInfo(u) { UseShellExecute = true }); } catch { }
                        }
                    }
                };

                // Open Floating Phone / Clean Camera Popout inside standalone Knit windows; external http(s) links in default browser!
                core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
                {
                    args.Handled = true;
                    string uri = args.Uri ?? "";
                    if (string.IsNullOrEmpty(uri) || uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return;
                    bool isLocalOrigin = uri.StartsWith("http://localhost:7777/", StringComparison.OrdinalIgnoreCase)
                        || uri.StartsWith("http://127.0.0.1:7777/", StringComparison.OrdinalIgnoreCase);
                    if (isLocalOrigin && uri.IndexOf("/phone-float", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        BeginInvoke((Action)delegate
                        {
                            if (_phoneFloatForm != null && !_phoneFloatForm.IsDisposed)
                            {
                                if (_phoneFloatForm.WindowState == FormWindowState.Minimized)
                                    _phoneFloatForm.WindowState = FormWindowState.Normal;
                                _phoneFloatForm.Show();
                                _phoneFloatForm.Activate();
                                NativeWin32.SetForegroundWindow(_phoneFloatForm.Handle);
                                return;
                            }
                            _phoneFloatForm = new KnitPopoutForm("Knit — Floating Phone", uri, _appDir, _wvDataDir, true, 385, 760, 260, 220);
                            _phoneFloatForm.FormClosed += delegate { _phoneFloatForm = null; };
                            _phoneFloatForm.Show();
                        });
                    }
                    else if (isLocalOrigin && uri.IndexOf("/cam-view", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        BeginInvoke((Action)delegate
                        {
                            var pop = new KnitPopoutForm("Knit — Clean Live Camera", uri, _appDir, _wvDataDir);
                            pop.Show();
                        });
                    }
                    else if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { }
                    }
                };

                core.NavigationCompleted += delegate
                {
                    _webView.Visible = true;
                    _splashPanel.Visible = false;
                };

                core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e)
                {
                    try
                    {
                        string src = core.Source ?? "";
                        if (!src.StartsWith("http://localhost:7777", StringComparison.OrdinalIgnoreCase)
                            && !src.StartsWith("http://127.0.0.1:7777", StringComparison.OrdinalIgnoreCase))
                            return;
                        string msg = e.TryGetWebMessageAsString() ?? "";
                        if (msg.StartsWith("notify_transfer|", StringComparison.Ordinal))
                        {
                            string[] parts = msg.Split(new char[] { '|' }, 3);
                            string nTitle = parts.Length > 1 && !string.IsNullOrEmpty(parts[1]) ? parts[1] : "Knit — Incoming File Transfer";
                            string nBody = parts.Length > 2 ? parts[2] : "Open Knit to approve or decline.";
                            BeginInvoke((Action)delegate { Program.ShowTransferNotification(nTitle, nBody); });
                        }
                    }
                    catch { }
                };

                if (!Program.IsEngineReady)
                {
                    await WaitForLocalServerAsync();
                }
                core.Navigate(Program.GetLocalAuthUrl("http://localhost:7777"));
            }
            catch (WebView2RuntimeNotFoundException)
            {
                _splashStatus.Text = "Microsoft Edge WebView2 Runtime is required.\nPlease re-run Knit Setup to install it automatically.";
                MessageBox.Show(
                    "Knit requires the Microsoft Edge WebView2 Runtime (built into Windows 11 & Windows 10).\n\nPlease run Knit-v1.0.1-Beta-Setup.exe to install it automatically.",
                    "Knit v1.0.1 Beta",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            }
            catch (Exception ex)
            {
                _splashStatus.Text = "Startup error: " + ex.Message;
            }
        }
    }

    internal static class Program
    {
        private static readonly object _serverLock = new object();
        private static Process _nodeProc;
        private static NotifyIcon _tray;
        private static ToolStripMenuItem _trayStatusItem;
        private static KnitMainForm _mainForm;
        private static System.Threading.Timer _watchdogTimer;
        private static string _appDir;
        private static string _wvDataDir;
        private static uint _showMsgId;
        private static volatile bool _exiting = false;
        private static volatile bool _engineReady = false;
        private static int _watchdogMisses = 0;

        public static bool IsEngineReady { get { return _engineReady; } }

        public static void ShowTransferNotification(string title, string body)
        {
            try
            {
                if (_tray != null)
                {
                    _tray.ShowBalloonTip(9000, title, body, ToolTipIcon.Info);
                }
            }
            catch { }
        }

        private static string TryReadTokenFromFile(string cfgPath)
        {
            try
            {
                if (string.IsNullOrEmpty(cfgPath) || !File.Exists(cfgPath)) return null;
                string raw = File.ReadAllText(cfgPath);
                var m = Regex.Match(raw, "\"token\"\\s*:\\s*\"([^\"]+)\"");
                if (m.Success && !string.IsNullOrWhiteSpace(m.Groups[1].Value))
                    return m.Groups[1].Value.Trim();
            }
            catch { }
            return null;
        }

        public static string GetLocalAuthUrl(string baseUrl)
        {
            try
            {
                string envDir = Environment.GetEnvironmentVariable("KNIT_DATA_DIR");
                string appDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Knit");
                string localAppDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Knit");
                bool inProgramFiles = !string.IsNullOrEmpty(_appDir) && _appDir.IndexOf("\\program files", StringComparison.OrdinalIgnoreCase) >= 0;

                string[] candidates = inProgramFiles
                    ? new[] {
                        string.IsNullOrEmpty(envDir) ? null : Path.Combine(envDir, "config.json"),
                        Path.Combine(appDataDir, "config.json"),
                        Path.Combine(localAppDataDir, "config.json"),
                        string.IsNullOrEmpty(_appDir) ? null : Path.Combine(_appDir, "config.json")
                    }
                    : new[] {
                        string.IsNullOrEmpty(envDir) ? null : Path.Combine(envDir, "config.json"),
                        string.IsNullOrEmpty(_appDir) ? null : Path.Combine(_appDir, "config.json"),
                        Path.Combine(appDataDir, "config.json"),
                        Path.Combine(localAppDataDir, "config.json")
                    };

                foreach (var p in candidates)
                {
                    string tok = TryReadTokenFromFile(p);
                    if (!string.IsNullOrEmpty(tok))
                    {
                        return baseUrl.TrimEnd('/') + "/?token=" + Uri.EscapeDataString(tok);
                    }
                }
            }
            catch { }
            return baseUrl;
        }

        private static bool IsPortListening(int port)
        {
            try
            {
                using (var tcp = new System.Net.Sockets.TcpClient())
                {
                    var ar = tcp.BeginConnect("127.0.0.1", port, null, null);
                    if (ar.AsyncWaitHandle.WaitOne(120))
                    {
                        tcp.EndConnect(ar);
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private static bool ProbeEngineHttp()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:7777/api/auth/status");
                req.Timeout = 600;
                req.ReadWriteTimeout = 600;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return ((int)resp.StatusCode >= 200 && (int)resp.StatusCode < 400);
                }
            }
            catch { return false; }
        }

        private static void UpdateTrayEngineStatus(bool ready)
        {
            _engineReady = ready;
            try
            {
                string tip = ready
                    ? "Knit v1.0.1 Beta — Engine Live (Ready for Phone)"
                    : "Knit v1.0.1 Beta — Starting engine...";
                string itemTxt = ready
                    ? "● Engine Live (Ready for Phone)"
                    : "○ Starting Knit Engine...";
                Action apply = delegate
                {
                    try
                    {
                        if (_tray != null) _tray.Text = tip;
                        if (_trayStatusItem != null)
                        {
                            _trayStatusItem.Text = itemTxt;
                            _trayStatusItem.ForeColor = ready
                                ? Color.FromArgb(16, 163, 127)
                                : Color.FromArgb(180, 130, 50);
                        }
                    }
                    catch { }
                };
                if (_mainForm != null && _mainForm.IsHandleCreated && !_mainForm.IsDisposed)
                {
                    _mainForm.BeginInvoke(apply);
                }
                else
                {
                    apply();
                }
            }
            catch { }
        }

        private static bool IsVirtualCamInstalled()
        {
            const string clsidPath = @"SOFTWARE\Classes\CLSID\{B5A2E580-4AB3-4506-B711-DC9E0F3B228C}\InprocServer32";
            const string dsClsidPath = @"SOFTWARE\Classes\CLSID\{5C2CD55C-92AD-4999-8666-912BD3E70010}\InprocServer32";
            const string kscamPath = @"SYSTEM\CurrentControlSet\Control\DeviceClasses\{e5323777-f976-4f5b-9b55-b94699c46e44}";
            try
            {
                using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                {
                    // Check Windows 10 DirectShow Knit Camera first
                    using (var dsk = hk.OpenSubKey(dsClsidPath))
                    {
                        if (dsk != null)
                        {
                            string dsDll = Convert.ToString(dsk.GetValue("") ?? "");
                            if (!string.IsNullOrEmpty(dsDll) && File.Exists(dsDll)) return true;
                        }
                    }

                    using (var ck = hk.OpenSubKey(clsidPath))
                    {
                        if (ck == null) return false;
                        string dllPath = Convert.ToString(ck.GetValue("") ?? "");
                        if (string.IsNullOrEmpty(dllPath) || !File.Exists(dllPath)) return false;
                        if (dllPath.IndexOf(@"\Users\", StringComparison.OrdinalIgnoreCase) >= 0) return false;
                    }
                    using (var dk = hk.OpenSubKey(kscamPath))
                    {
                        if (dk == null) return false;
                        foreach (string sub in dk.GetSubKeyNames())
                        {
                            using (var sk = dk.OpenSubKey(sub))
                            {
                                if (sk == null) continue;
                                string fn0 = Convert.ToString(sk.GetValue("FriendlyName") ?? "");
                                if (fn0.IndexOf("Knit Camera", StringComparison.OrdinalIgnoreCase) >= 0 || fn0.IndexOf("NexusHub", StringComparison.OrdinalIgnoreCase) >= 0) return true;
                                foreach (string child in sk.GetSubKeyNames())
                                {
                                    using (var csk = sk.OpenSubKey(child))
                                    {
                                        if (csk == null) continue;
                                        string fn1 = Convert.ToString(csk.GetValue("FriendlyName") ?? "");
                                        if (fn1.IndexOf("Knit Camera", StringComparison.OrdinalIgnoreCase) >= 0 || fn1.IndexOf("NexusHub", StringComparison.OrdinalIgnoreCase) >= 0) return true;
                                        using (var dp = csk.OpenSubKey("Device Parameters"))
                                        {
                                            string fn2 = dp != null ? Convert.ToString(dp.GetValue("FriendlyName") ?? "") : "";
                                            if (fn2.IndexOf("Knit Camera", StringComparison.OrdinalIgnoreCase) >= 0 || fn2.IndexOf("NexusHub", StringComparison.OrdinalIgnoreCase) >= 0) return true;
                                        }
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

        private static void KillOldServersSilent()
        {
            try
            {
                var psi = new ProcessStartInfo("powershell.exe",
                    "-NoProfile -WindowStyle Hidden -Command \"$pids = @(Get-NetTCPConnection -LocalPort 7777,7778 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique); foreach($p in $pids){ if($p -gt 0){ Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }; Get-Process WinBridge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue\"")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (var p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(3500);
                }
            }
            catch { }
        }

        private static string FindNodeExe()
        {
            string bundled = Path.Combine(_appDir, "tools", "node.exe");
            if (File.Exists(bundled)) return bundled;
            string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            if (File.Exists(pf)) return pf;
            return "node.exe";
        }

        private static void StartServer()
        {
            lock (_serverLock)
            {
                if (_exiting) return;
                UpdateTrayEngineStatus(false);
                StopServer();
                // Skip slow PowerShell cleanup on clean Windows startup when ports 7777/7778 are already free!
                if (IsPortListening(7777) || IsPortListening(7778))
                {
                    KillOldServersSilent();
                }

                for (int attempt = 0; attempt < 3 && !_exiting; attempt++)
                {
                    try
                    {
                        var psi = new ProcessStartInfo(FindNodeExe(), "--max-old-space-size=128 server.mjs")
                        {
                            WorkingDirectory = _appDir,
                            CreateNoWindow = true,
                            UseShellExecute = false,
                            WindowStyle = ProcessWindowStyle.Hidden,
                            RedirectStandardOutput = true,
                            RedirectStandardError = true
                        };
                        string toolsDir = Path.Combine(_appDir, "tools");
                        string scrcpyDir = Path.Combine(toolsDir, "scrcpy");
                        string curPath = Environment.GetEnvironmentVariable("PATH") ?? "";
                        psi.EnvironmentVariables["PATH"] = toolsDir + ";" + scrcpyDir + ";" + curPath;

                        var proc = Process.Start(psi);
                        if (proc != null)
                        {
                            _nodeProc = proc;
                            proc.BeginOutputReadLine();
                            proc.BeginErrorReadLine();
                            proc.EnableRaisingEvents = true;
                            proc.Exited += delegate
                            {
                                UpdateTrayEngineStatus(false);
                                if (!_exiting)
                                {
                                    ThreadPool.QueueUserWorkItem(delegate
                                    {
                                        Thread.Sleep(1500);
                                        if (!_exiting)
                                        {
                                            try { StartServer(); } catch { }
                                        }
                                    });
                                }
                            };
                            break;
                        }
                    }
                    catch
                    {
                        Thread.Sleep(1200 * (attempt + 1));
                    }
                }
            }

            // Verify engine comes online immediately in background (even in --silent Windows startup mode!)
            ThreadPool.QueueUserWorkItem(delegate
            {
                for (int i = 0; i < 40 && !_exiting; i++)
                {
                    if (ProbeEngineHttp())
                    {
                        _watchdogMisses = 0;
                        UpdateTrayEngineStatus(true);
                        return;
                    }
                    Thread.Sleep(250);
                }
            });
        }

        private static void EngineWatchdogTick(object state)
        {
            if (_exiting) return;
            try
            {
                bool alive = (_nodeProc != null && !_nodeProc.HasExited) && ProbeEngineHttp();
                if (alive)
                {
                    _watchdogMisses = 0;
                    if (!_engineReady) UpdateTrayEngineStatus(true);
                    return;
                }
                _watchdogMisses++;
                UpdateTrayEngineStatus(false);
                // If engine failed early during Windows boot or crashed silently, automatically start it!
                if (_watchdogMisses >= 2 || _nodeProc == null || _nodeProc.HasExited)
                {
                    _watchdogMisses = 0;
                    StartServer();
                }
            }
            catch { }
        }

        private static void StopServer()
        {
            try
            {
                if (_nodeProc != null && !_nodeProc.HasExited)
                {
                    _nodeProc.Kill();
                    _nodeProc.WaitForExit(1500);
                }
            }
            catch { }
            _nodeProc = null;
            try
            {
                foreach (var wb in Process.GetProcessesByName("WinBridge"))
                {
                    try { wb.Kill(); } catch { }
                }
            }
            catch { }
        }

        private static void RunSystemSetupElevated()
        {
            string setupCmd = Path.Combine(_appDir, "scripts", "setup-system.cmd");
            if (!File.Exists(setupCmd)) setupCmd = Path.Combine(_appDir, "Install-VirtualCam.bat");
            if (!File.Exists(setupCmd)) return;
            try
            {
                var p = Process.Start(new ProcessStartInfo("cmd.exe", "/c \"" + setupCmd + "\" \"" + _appDir.TrimEnd('\\') + "\"")
                {
                    Verb = "runas",
                    UseShellExecute = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                });
                if (p != null) p.WaitForExit(15000);
            }
            catch { }
        }

        private static void ExitApplication()
        {
            _exiting = true;
            try { if (_watchdogTimer != null) { _watchdogTimer.Dispose(); _watchdogTimer = null; } } catch { }
            StopServer();
            if (_tray != null) { _tray.Visible = false; _tray.Dispose(); _tray = null; }
            if (_mainForm != null && !_mainForm.IsDisposed)
            {
                _mainForm.ForceQuit = true;
                _mainForm.Close();
            }
            Application.Exit();
        }

        [STAThread]
        public static void Main(string[] args)
        {
            try { NativeWin32.SetCurrentProcessExplicitAppUserModelID("AmmarWael.Knit.Desktop"); } catch { }
            _showMsgId = NativeWin32.RegisterWindowMessage("Knit_ShowMainWindow_v1");

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool silent = false;
            if (args != null)
            {
                foreach (var a in args)
                {
                    if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase) || string.Equals(a, "--tray", StringComparison.OrdinalIgnoreCase))
                        silent = true;
                }
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "Knit_StandaloneDesktop_SingleInstance_v1", out createdNew))
            {
                if (!createdNew)
                {
                    // Bring existing standalone Knit window immediately to front!
                    if (!silent && _showMsgId != 0)
                    {
                        NativeWin32.PostMessage((IntPtr)NativeWin32.HWND_BROADCAST, _showMsgId, IntPtr.Zero, IntPtr.Zero);
                    }
                    return;
                }

                _appDir = AppDomain.CurrentDomain.BaseDirectory;
                _wvDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Knit",
                    "WebView2Data"
                );

                // Start embedded Node engine IMMEDIATELY on launch (including --silent Windows Startup!)
                // Never block engine boot behind a UAC VirtualCam repair prompt in silent tray startup.
                ThreadPool.QueueUserWorkItem(delegate { try { StartServer(); } catch { } });
                if (!silent && !IsVirtualCamInstalled() && (File.Exists(Path.Combine(_appDir, "vcam", "KnitCameraSource.dll")) || File.Exists(Path.Combine(_appDir, "vcam", "UnityCaptureFilter64.dll"))))
                {
                    RunSystemSetupElevated();
                }

                _mainForm = new KnitMainForm(_appDir, _wvDataDir, _showMsgId);

                var menu = new ContextMenuStrip();
                _trayStatusItem = new ToolStripMenuItem("○ Starting Knit Engine...")
                {
                    Enabled = false,
                    ForeColor = Color.FromArgb(180, 130, 50)
                };
                menu.Items.Add(_trayStatusItem);
                menu.Items.Add(new ToolStripSeparator());
                var openItem = new ToolStripMenuItem("Open Knit", null, delegate { _mainForm.ShowAndFocus(); });
                openItem.Font = new Font(openItem.Font, FontStyle.Bold);
                menu.Items.Add(openItem);
                menu.Items.Add("Restart Engine", null, delegate
                {
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        StartServer();
                        Thread.Sleep(900);
                        if (_mainForm != null && _mainForm.IsHandleCreated)
                        {
                            _mainForm.BeginInvoke((Action)delegate { _mainForm.ReloadUi(); });
                        }
                    });
                });
                menu.Items.Add("Repair Virtual Camera & Firewall", null, delegate
                {
                    ThreadPool.QueueUserWorkItem(delegate { RunSystemSetupElevated(); });
                });
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("Exit Knit", null, delegate { ExitApplication(); });

                _tray = new NotifyIcon
                {
                    Icon = NativeWin32.LoadSharpTrayIcon(_appDir),
                    Text = "Knit v1.0.1 Beta — Starting engine...",
                    Visible = true,
                    ContextMenuStrip = menu
                };
                _tray.DoubleClick += delegate { _mainForm.ShowAndFocus(); };
                _tray.BalloonTipClicked += delegate { _mainForm.ShowAndFocus(); };

                // Continuous background engine watchdog guarantees engine stays alive right from Windows login!
                _watchdogTimer = new System.Threading.Timer(EngineWatchdogTick, null, 8000, 10000);

                if (!silent)
                {
                    Application.Run(_mainForm);
                }
                else
                {
                    // Pre-create hidden handle so single-instance PostMessage wakes the window cleanly even in --silent tray mode!
                    IntPtr ensureHandle = _mainForm.Handle;
                    Application.Run();
                }

                _exiting = true;
                try { if (_watchdogTimer != null) { _watchdogTimer.Dispose(); _watchdogTimer = null; } } catch { }
                StopServer();
                if (_tray != null) { _tray.Visible = false; _tray.Dispose(); }
            }
        }
    }
}
