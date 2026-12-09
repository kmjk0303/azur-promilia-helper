$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies @("System.Drawing.dll") @"
using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

public static class Win32Input {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT {
    public int X;
    public int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion U;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  public static extern int GetSystemMetrics(int nIndex);

  [DllImport("user32.dll")]
  public static extern bool SetCursorPos(int X, int Y);

  [DllImport("user32.dll")]
  public static extern bool GetCursorPos(out POINT lpPoint);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  [DllImport("user32.dll")]
  public static extern uint MapVirtualKey(uint uCode, uint uMapType);

  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

  public const uint SMTO_ABORTIFHUNG = 0x0002;

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr WindowFromPoint(POINT Point);

  [DllImport("user32.dll")]
  public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

  public const uint GA_ROOT = 2;

  [DllImport("user32.dll")]
  public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);

  public const uint PW_CLIENTONLY        = 0x00000001;
  public const uint PW_RENDERFULLCONTENT = 0x00000002;

  public const uint INPUT_MOUSE = 0;
  public const uint INPUT_KEYBOARD = 1;
  public const uint MOUSEEVENTF_MOVE        = 0x0001;
  public const uint MOUSEEVENTF_LEFTDOWN    = 0x0002;
  public const uint MOUSEEVENTF_LEFTUP      = 0x0004;
  public const uint MOUSEEVENTF_WHEEL       = 0x0800;
  public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
  public const uint MOUSEEVENTF_ABSOLUTE    = 0x8000;
  public const uint KEYEVENTF_KEYUP         = 0x0002;

  // Win32 Window Messages (ok-script / MaaFramework full activation + input chain)
  public const uint WM_ACTIVATE      = 0x0006;
  public const uint WM_SETFOCUS      = 0x0007;
  public const uint WM_ACTIVATEAPP   = 0x001C;
  public const uint WM_SETCURSOR     = 0x0020;
  public const uint WM_MOUSEACTIVATE = 0x0021;
  public const uint WM_NCACTIVATE    = 0x0086;
  public const uint WM_KEYDOWN       = 0x0100;
  public const uint WM_KEYUP         = 0x0101;
  public const uint WM_CHAR          = 0x0102;
  public const uint WM_MOUSEMOVE     = 0x0200;
  public const uint WM_LBUTTONDOWN   = 0x0201;
  public const uint WM_LBUTTONUP     = 0x0202;
  public const uint WM_MOUSEWHEEL    = 0x020A;
  public const uint WM_CAPTURECHANGED = 0x0215;

  private static void DispatchMsg(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam, bool useSend) {
    if (hWnd == IntPtr.Zero) return;
    if (useSend) {
      IntPtr dummy;
      SendMessageTimeout(hWnd, msg, wParam, lParam, SMTO_ABORTIFHUNG, 600, out dummy);
    } else {
      PostMessage(hWnd, msg, wParam, lParam);
    }
  }

  // Full ok-script style activation chain: convinces background windows they are active & focused
  // without calling SetForegroundWindow or moving the physical cursor.
  public static void SendFakeActivate(IntPtr topHwnd, IntPtr msgHwnd, bool useSend) {
    IntPtr top = topHwnd != IntPtr.Zero ? topHwnd : msgHwnd;
    DispatchMsg(top, WM_ACTIVATEAPP, (IntPtr)1, IntPtr.Zero, useSend);
    DispatchMsg(top, WM_NCACTIVATE, (IntPtr)1, IntPtr.Zero, useSend);
    DispatchMsg(top, WM_ACTIVATE, (IntPtr)1, IntPtr.Zero, useSend);
    if (msgHwnd != IntPtr.Zero && msgHwnd != top) {
      DispatchMsg(msgHwnd, WM_ACTIVATE, (IntPtr)1, IntPtr.Zero, useSend);
    }
    DispatchMsg(msgHwnd, WM_SETFOCUS, IntPtr.Zero, IntPtr.Zero, useSend);
  }

  // Self window title escaped as pure ASCII Unicode to avoid CP950/Big5 issues
  private const string SELF_TITLE = "\u85CD\u539F\u5C0F\u52A9\u624B";

  private static IntPtr MakeLParam(int x, int y) {
    return (IntPtr)(((y & 0xFFFF) << 16) | (x & 0xFFFF));
  }

  private static uint SendMouseAbs(int x, int y, uint flags, uint mouseData = 0) {
    int vx = GetSystemMetrics(76);
    int vy = GetSystemMetrics(77);
    int vw = Math.Max(1, GetSystemMetrics(78));
    int vh = Math.Max(1, GetSystemMetrics(79));

    int normX = (int)Math.Round(((x - vx) * 65535.0) / Math.Max(1, vw - 1));
    int normY = (int)Math.Round(((y - vy) * 65535.0) / Math.Max(1, vh - 1));

    var inp = new INPUT[1];
    inp[0].type = INPUT_MOUSE;
    inp[0].U.mi = new MOUSEINPUT {
      dx = normX,
      dy = normY,
      mouseData = mouseData,
      dwFlags = flags | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
      time = 0,
      dwExtraInfo = UIntPtr.Zero
    };
    return SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
  }

  private static uint SendMouseRel(int dx, int dy, uint flags, uint mouseData = 0) {
    var inp = new INPUT[1];
    inp[0].type = INPUT_MOUSE;
    inp[0].U.mi = new MOUSEINPUT {
      dx = dx,
      dy = dy,
      mouseData = mouseData,
      dwFlags = flags,
      time = 0,
      dwExtraInfo = UIntPtr.Zero
    };
    return SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
  }

  public static string GetWinClass(IntPtr hWnd) {
    var sb = new StringBuilder(128);
    GetClassName(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static string GetWinTitle(IntPtr hWnd) {
    var sb = new StringBuilder(256);
    GetWindowText(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static IntPtr FindWindowByTitleSubstr(string needle) {
    if (string.IsNullOrEmpty(needle)) return IntPtr.Zero;
    IntPtr exact = IntPtr.Zero;
    IntPtr partial = IntPtr.Zero;
    string lowerNeedle = needle.ToLowerInvariant();

    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      string title = GetWinTitle(hWnd);
      if (string.IsNullOrWhiteSpace(title)) return true;
      if (title.Contains(SELF_TITLE)) return true;

      RECT rc;
      if (!GetClientRect(hWnd, out rc)) return true;
      // A minimized window has a 0x0 client rect: skip the size filter so callers get isMinimized instead of "not found"
      if (!IsIconic(hWnd) && ((rc.Right - rc.Left) < 300 || (rc.Bottom - rc.Top) < 200)) return true;

      string lowerTitle = title.ToLowerInvariant();
      if (lowerTitle == lowerNeedle) {
        exact = hWnd;
        return false;
      }
      if (partial == IntPtr.Zero && (lowerTitle.Contains(lowerNeedle) || (lowerTitle.Length >= 3 && lowerNeedle.Contains(lowerTitle)))) {
        partial = hWnd;
      }
      return true;
    }, IntPtr.Zero);

    return exact != IntPtr.Zero ? exact : partial;
  }

  // If the top-level window hosts a large child rendering canvas (e.g. UnityWndClass), return it for message delivery
  public static IntPtr ResolveRenderChild(IntPtr topHwnd) {
    if (topHwnd == IntPtr.Zero) return IntPtr.Zero;
    RECT parentRc;
    if (!GetClientRect(topHwnd, out parentRc)) return topHwnd;
    int pw = Math.Max(1, parentRc.Right - parentRc.Left);
    int ph = Math.Max(1, parentRc.Bottom - parentRc.Top);

    IntPtr best = topHwnd;
    EnumChildWindows(topHwnd, (ch, lp) => {
      if (!IsWindowVisible(ch)) return true;
      RECT crc;
      if (!GetClientRect(ch, out crc)) return true;
      int cw = crc.Right - crc.Left;
      int chh = crc.Bottom - crc.Top;
      string cls = GetWinClass(ch);
      if (cw >= pw * 0.8 && chh >= ph * 0.8) {
        if (cls.IndexOf("Unity", StringComparison.OrdinalIgnoreCase) >= 0 || cls.IndexOf("Render", StringComparison.OrdinalIgnoreCase) >= 0) {
          best = ch;
          return false;
        }
      }
      return true;
    }, IntPtr.Zero);
    return best;
  }

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

  // Outer window bounds (incl. title bar, excl. shadow) = area captured by a desktopCapturer window source
  public static int[] GetWindowOuterBounds(IntPtr hWnd) {
    RECT rc;
    bool ok = false;
    try { ok = DwmGetWindowAttribute(hWnd, 9, out rc, Marshal.SizeOf(typeof(RECT))) == 0; }
    catch { ok = false; rc = new RECT(); }
    if (!ok && !GetWindowRect(hWnd, out rc)) return null;
    return new int[] { rc.Left, rc.Top, rc.Right - rc.Left, rc.Bottom - rc.Top };
  }

  public static int[] GetWindowClientBounds(IntPtr hWnd) {
    RECT rc;
    if (!GetClientRect(hWnd, out rc)) return null;
    POINT pt = new POINT { X = 0, Y = 0 };
    if (!ClientToScreen(hWnd, ref pt)) return null;
    return new int[] { pt.X, pt.Y, rc.Right - rc.Left, rc.Bottom - rc.Top };
  }

  // Mode 1: Seize (smooth SendInput cursor move + click)
  public static uint ClickSeize(int x, int y) {
    POINT cur;
    GetCursorPos(out cur);
    for (int i = 1; i <= 4; i++) {
      int mx = cur.X + (x - cur.X) * i / 4;
      int my = cur.Y + (y - cur.Y) * i / 4;
      SetCursorPos(mx, my);
      SendMouseAbs(mx, my, MOUSEEVENTF_MOVE);
      System.Threading.Thread.Sleep(10);
    }
    System.Threading.Thread.Sleep(25);
    uint s1 = SendMouseAbs(x, y, MOUSEEVENTF_MOVE | MOUSEEVENTF_LEFTDOWN);
    uint s2 = 0;
    try {
      System.Threading.Thread.Sleep(55);
    } finally {
      // Always release the button, otherwise it stays pressed system-wide
      s2 = SendMouseAbs(x, y, MOUSEEVENTF_MOVE | MOUSEEVENTF_LEFTUP);
    }
    System.Threading.Thread.Sleep(25);
    return s1 + s2;
  }

  // Mode 2-5: PostMessage / SendMessage (with ok-script full activation chain, optional cursor flash-restore)
  public static void ClickMsg(IntPtr topHwnd, IntPtr hWnd, int clientX, int clientY, int screenX, int screenY, bool useSend, bool moveCursor) {
    // Unity ignores the message lParam and reads the real cursor position, so the *_cursor modes
    // park the cursor on the target briefly for the click and immediately restore it where the user had it.
    POINT saved;
    GetCursorPos(out saved);
    try {
      if (moveCursor) {
        SetCursorPos(screenX, screenY);
        System.Threading.Thread.Sleep(45);
      }
      IntPtr lp = MakeLParam(clientX, clientY);
      IntPtr top = topHwnd != IntPtr.Zero ? topHwnd : hWnd;
      SendFakeActivate(top, hWnd, useSend);
      DispatchMsg(hWnd, WM_MOUSEACTIVATE, top, (IntPtr)((int)(WM_LBUTTONDOWN << 16) | 1), useSend);
      DispatchMsg(hWnd, WM_SETCURSOR, hWnd, (IntPtr)((int)(WM_MOUSEMOVE << 16) | 1), useSend);
      DispatchMsg(hWnd, WM_MOUSEMOVE, IntPtr.Zero, lp, useSend);
      System.Threading.Thread.Sleep(45);
      DispatchMsg(hWnd, WM_SETCURSOR, hWnd, (IntPtr)((int)(WM_LBUTTONDOWN << 16) | 1), useSend);
      DispatchMsg(hWnd, WM_LBUTTONDOWN, (IntPtr)1, lp, useSend);
      System.Threading.Thread.Sleep(75);
      DispatchMsg(hWnd, WM_LBUTTONUP, IntPtr.Zero, lp, useSend);
      if (moveCursor) {
        // allow background Unity (20-30fps) at least 2 full frames to process button-up before restoring cursor
        System.Threading.Thread.Sleep(95);
      } else {
        System.Threading.Thread.Sleep(45);
      }
    } finally {
      if (moveCursor) {
        SetCursorPos(saved.X, saved.Y);
      }
    }
  }

  public static void DragSeize(int x1, int y1, int x2, int y2, int steps) {
    if (steps < 20) steps = 20;
    SetCursorPos(x1, y1);
    SendMouseAbs(x1, y1, MOUSEEVENTF_MOVE);
    System.Threading.Thread.Sleep(60);
    SendMouseAbs(x1, y1, MOUSEEVENTF_MOVE | MOUSEEVENTF_LEFTDOWN);
    try {
      System.Threading.Thread.Sleep(90);
      for (int i = 1; i <= steps; i++) {
        double t = (double)i / steps;
        // Smooth cubic ease-out using ONLY absolute positioning (never mix SendMouseRel + SendMouseAbs, which causes backward snap jitter!)
        double e = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
        int cx = (int)Math.Round(x1 + (x2 - x1) * e);
        int cy = (int)Math.Round(y1 + (y2 - y1) * e);
        SetCursorPos(cx, cy);
        SendMouseAbs(cx, cy, MOUSEEVENTF_MOVE);
        System.Threading.Thread.Sleep(18);
      }
      // Hold completely stationary at endpoint with zero-delta heartbeats so Unity ScrollRect drag velocity decays to zero (prevents snap-back)
      SetCursorPos(x2, y2);
      SendMouseAbs(x2, y2, MOUSEEVENTF_MOVE);
      System.Threading.Thread.Sleep(110);
      SendMouseAbs(x2, y2, MOUSEEVENTF_MOVE);
      System.Threading.Thread.Sleep(130);
    } finally {
      // Always release the button, otherwise it stays pressed system-wide
      SendMouseAbs(x2, y2, MOUSEEVENTF_MOVE | MOUSEEVENTF_LEFTUP);
    }
    System.Threading.Thread.Sleep(180);
  }

  public static void DragMsg(IntPtr topHwnd, IntPtr hWnd, int cx1, int cy1, int cx2, int cy2, int sx1, int sy1, int sx2, int sy2, int steps, bool useSend, bool moveCursor) {
    if (steps < 20) steps = 20;
    POINT saved;
    GetCursorPos(out saved);
    bool buttonDown = false;
    try {
      if (moveCursor) {
        SetCursorPos(sx1, sy1);
        System.Threading.Thread.Sleep(60);
      }
      IntPtr top = topHwnd != IntPtr.Zero ? topHwnd : hWnd;
      SendFakeActivate(top, hWnd, useSend);
      DispatchMsg(hWnd, WM_MOUSEACTIVATE, top, (IntPtr)((int)(WM_LBUTTONDOWN << 16) | 1), useSend);
      DispatchMsg(hWnd, WM_SETCURSOR, hWnd, (IntPtr)((int)(WM_MOUSEMOVE << 16) | 1), useSend);
      DispatchMsg(hWnd, WM_MOUSEMOVE, IntPtr.Zero, MakeLParam(cx1, cy1), useSend);
      System.Threading.Thread.Sleep(55);
      DispatchMsg(hWnd, WM_LBUTTONDOWN, (IntPtr)1, MakeLParam(cx1, cy1), useSend);
      buttonDown = true;
      System.Threading.Thread.Sleep(95);
      for (int i = 1; i <= steps; i++) {
        double t = (double)i / steps;
        double e = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
        int cx = (int)Math.Round(cx1 + (cx2 - cx1) * e);
        int cy = (int)Math.Round(cy1 + (cy2 - cy1) * e);
        if (moveCursor) {
          int sx = (int)Math.Round(sx1 + (sx2 - sx1) * e);
          int sy = (int)Math.Round(sy1 + (sy2 - sy1) * e);
          SetCursorPos(sx, sy);
        }
        DispatchMsg(hWnd, WM_MOUSEMOVE, (IntPtr)1, MakeLParam(cx, cy), useSend);
        System.Threading.Thread.Sleep(20);
      }
      // Stationary zero-velocity hold at endpoint so Unity ScrollRect stops moving before mouse-up
      if (moveCursor) {
        SetCursorPos(sx2, sy2);
      }
      System.Threading.Thread.Sleep(100);
      DispatchMsg(hWnd, WM_MOUSEMOVE, (IntPtr)1, MakeLParam(cx2, cy2), useSend);
      System.Threading.Thread.Sleep(120);
      // Release left button synchronously and notify capture end before restoring physical cursor
      DispatchMsg(hWnd, WM_LBUTTONUP, IntPtr.Zero, MakeLParam(cx2, cy2), true);
      DispatchMsg(hWnd, WM_CAPTURECHANGED, IntPtr.Zero, IntPtr.Zero, true);
      buttonDown = false;
      System.Threading.Thread.Sleep(60);
      DispatchMsg(hWnd, WM_MOUSEMOVE, IntPtr.Zero, MakeLParam(cx2, cy2), true);
      if (moveCursor) {
        System.Threading.Thread.Sleep(320);
      } else {
        System.Threading.Thread.Sleep(140);
      }
    } finally {
      if (buttonDown) {
        DispatchMsg(hWnd, WM_LBUTTONUP, IntPtr.Zero, MakeLParam(cx2, cy2), true);
        DispatchMsg(hWnd, WM_CAPTURECHANGED, IntPtr.Zero, IntPtr.Zero, true);
        System.Threading.Thread.Sleep(140);
      }
      if (moveCursor) {
        SetCursorPos(saved.X, saved.Y);
      }
    }
  }

  private static bool IsPointOnTargetWindow(IntPtr topHwnd, int screenX, int screenY) {
    if (topHwnd == IntPtr.Zero) return false;
    POINT pt = new POINT { X = screenX, Y = screenY };
    IntPtr hit = WindowFromPoint(pt);
    if (hit == IntPtr.Zero) return false;
    IntPtr root = GetAncestor(hit, GA_ROOT);
    return hit == topHwnd || root == topHwnd;
  }

  public static void ScrollSeize(int x, int y, int delta) {
    SetCursorPos(x, y);
    SendMouseAbs(x, y, MOUSEEVENTF_MOVE);
    System.Threading.Thread.Sleep(55);
    int notches = Math.Max(1, (int)Math.Round(Math.Abs(delta) / 120.0));
    int stepDelta = delta >= 0 ? 120 : -120;
    for (int i = 0; i < notches; i++) {
      SendMouseRel(0, 0, MOUSEEVENTF_WHEEL, unchecked((uint)stepDelta));
      if (i + 1 < notches) System.Threading.Thread.Sleep(40);
    }
    System.Threading.Thread.Sleep(75);
  }

  public static void ScrollMsg(IntPtr topHwnd, IntPtr hWnd, int clientX, int clientY, int screenX, int screenY, int delta, bool useSend, bool moveCursor) {
    POINT saved;
    GetCursorPos(out saved);
    try {
      if (moveCursor) {
        SetCursorPos(screenX, screenY);
        // Give Unity at least 1-2 frames to register cursor hover over the ScrollRect
        System.Threading.Thread.Sleep(55);
      }
      IntPtr top = topHwnd != IntPtr.Zero ? topHwnd : hWnd;
      IntPtr lParam = MakeLParam(screenX, screenY);
      IntPtr clientLp = MakeLParam(clientX, clientY);
      int notches = Math.Max(1, (int)Math.Round(Math.Abs(delta) / 120.0));
      int stepDelta = delta >= 0 ? 120 : -120;
      // If cursor is directly over the visible game window (not covered by another app),
      // send genuine OS MOUSEEVENTF_WHEEL notches (scrolls inactive windows on Win10/11 with zero focus steal and 100% Unity reliability).
      bool useOsWheel = moveCursor && IsPointOnTargetWindow(top, screenX, screenY);
      if (useOsWheel) {
        SendMouseAbs(screenX, screenY, MOUSEEVENTF_MOVE);
        System.Threading.Thread.Sleep(35);
        for (int i = 0; i < notches; i++) {
          SendMouseRel(0, 0, MOUSEEVENTF_WHEEL, unchecked((uint)stepDelta));
          if (i + 1 < notches) System.Threading.Thread.Sleep(42);
        }
        System.Threading.Thread.Sleep(110);
      } else {
        IntPtr wParam = new IntPtr(unchecked((int)((uint)(stepDelta & 0xFFFF) << 16)));
        SendFakeActivate(top, hWnd, useSend);
        DispatchMsg(hWnd, WM_SETCURSOR, hWnd, (IntPtr)((int)(WM_MOUSEMOVE << 16) | 1), useSend);
        DispatchMsg(hWnd, WM_MOUSEMOVE, IntPtr.Zero, clientLp, useSend);
        System.Threading.Thread.Sleep(55);
        for (int i = 0; i < notches; i++) {
          DispatchMsg(hWnd, WM_MOUSEWHEEL, wParam, lParam, useSend);
          if (top != hWnd) {
            DispatchMsg(top, WM_MOUSEWHEEL, wParam, lParam, useSend);
          }
          if (i + 1 < notches) System.Threading.Thread.Sleep(42);
        }
        System.Threading.Thread.Sleep(110);
      }
    } finally {
      if (moveCursor) {
        SetCursorPos(saved.X, saved.Y);
      }
    }
  }

  public static uint KeySeize(ushort vk) {
    ushort scan = (ushort)MapVirtualKey(vk, 0);
    var down = new INPUT[1];
    down[0].type = INPUT_KEYBOARD;
    down[0].U.ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = 0, time = 0, dwExtraInfo = UIntPtr.Zero };
    uint s1 = SendInput(1, down, Marshal.SizeOf(typeof(INPUT)));
    var up = new INPUT[1];
    up[0].type = INPUT_KEYBOARD;
    up[0].U.ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = KEYEVENTF_KEYUP, time = 0, dwExtraInfo = UIntPtr.Zero };
    uint s2 = 0;
    try {
      System.Threading.Thread.Sleep(55);
    } finally {
      // Always release the key, otherwise it stays held system-wide
      s2 = SendInput(1, up, Marshal.SizeOf(typeof(INPUT)));
    }
    System.Threading.Thread.Sleep(35);
    return s1 + s2;
  }

  public static void KeyMsg(IntPtr topHwnd, IntPtr hWnd, ushort vk, bool useSend) {
    uint scan = MapVirtualKey(vk, 0);
    uint ext = (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E ? (1u << 24) : 0u;
    IntPtr lpDown = (IntPtr)(1u | (scan << 16) | ext);
    IntPtr lpUp   = (IntPtr)(1u | (scan << 16) | ext | (1u << 30) | (1u << 31));
    IntPtr top = topHwnd != IntPtr.Zero ? topHwnd : hWnd;
    SendFakeActivate(top, hWnd, useSend);
    System.Threading.Thread.Sleep(20);
    DispatchMsg(hWnd, WM_KEYDOWN, (IntPtr)vk, lpDown, useSend);
    if ((vk >= 0x41 && vk <= 0x5A) || (vk >= 0x30 && vk <= 0x39)) {
      DispatchMsg(hWnd, WM_CHAR, (IntPtr)vk, lpDown, useSend);
    }
    System.Threading.Thread.Sleep(55);
    DispatchMsg(hWnd, WM_KEYUP, (IntPtr)vk, lpUp, useSend);
    System.Threading.Thread.Sleep(35);
  }

  public class BgCaptureResult {
    public string B64;
    public int Width;
    public int Height;
    public bool IsBlack;
    public string Backend;
  }

  // ===== Windows Graphics Capture (WGC) Native GPU Background Capture (Win10 1903+ / Win11) =====
  [StructLayout(LayoutKind.Sequential)]
  private struct SizeInt32 { public int Width; public int Height; }

  [StructLayout(LayoutKind.Sequential)]
  private struct D3D11_TEXTURE2D_DESC {
    public uint Width, Height, MipLevels, ArraySize, Format, SampleCount, SampleQuality, Usage, BindFlags, CPUAccessFlags, MiscFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct D3D11_MAPPED_SUBRESOURCE {
    public IntPtr pData;
    public uint RowPitch;
    public uint DepthPitch;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct D3D11_BOX {
    public uint left, top, front, right, bottom, back;
  }

  [DllImport("d3d11.dll", CallingConvention = CallingConvention.StdCall)]
  private static extern int D3D11CreateDevice(
    IntPtr pAdapter, int DriverType, IntPtr Software, uint Flags,
    IntPtr pFeatureLevels, uint FeatureLevels, uint SDKVersion,
    out IntPtr ppDevice, out int pFeatureLevel, out IntPtr ppImmediateContext);

  [DllImport("d3d11.dll", CallingConvention = CallingConvention.StdCall)]
  private static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgiDevice, out IntPtr graphicsDevice);

  [DllImport("combase.dll", CallingConvention = CallingConvention.StdCall)]
  private static extern int RoInitialize(int initType);

  [DllImport("combase.dll", CallingConvention = CallingConvention.StdCall)]
  private static extern int RoGetActivationFactory(IntPtr activatableClassId, ref Guid iid, out IntPtr factory);

  [DllImport("combase.dll", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Unicode)]
  private static extern int WindowsCreateString(string sourceString, uint length, out IntPtr hstring);

  [DllImport("combase.dll", CallingConvention = CallingConvention.StdCall)]
  private static extern int WindowsDeleteString(IntPtr hstring);

  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int CreateForWindowDel(IntPtr self, IntPtr hwnd, ref Guid iid, out IntPtr result);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int GetSizeDel(IntPtr self, out SizeInt32 size);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int CreateFreeThreadedDel(IntPtr self, IntPtr device, int pixelFormat, int numBuffers, SizeInt32 size, out IntPtr pool);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int RecreatePoolDel(IntPtr self, IntPtr device, int pixelFormat, int numBuffers, SizeInt32 size);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int TryGetNextFrameDel(IntPtr self, out IntPtr frame);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int CreateCaptureSessionDel(IntPtr self, IntPtr item, out IntPtr session);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int StartCaptureDel(IntPtr self);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int PutBoolDel(IntPtr self, [MarshalAs(UnmanagedType.I1)] bool val);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int GetSurfaceDel(IntPtr self, out IntPtr surface);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int CloseDel(IntPtr self);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int GetInterfaceDel(IntPtr self, ref Guid iid, out IntPtr obj);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate void GetTexDescDel(IntPtr self, out D3D11_TEXTURE2D_DESC desc);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int CreateTexture2DDel(IntPtr self, ref D3D11_TEXTURE2D_DESC desc, IntPtr initData, out IntPtr tex);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate int MapDel(IntPtr self, IntPtr res, uint subres, uint mapType, uint mapFlags, out D3D11_MAPPED_SUBRESOURCE mapped);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate void UnmapDel(IntPtr self, IntPtr res, uint subres);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  private delegate void CopySubresourceRegionDel(IntPtr self, IntPtr dst, uint dstSub, uint dstX, uint dstY, uint dstZ, IntPtr src, uint srcSub, ref D3D11_BOX srcBox);

  private static T VTable<T>(IntPtr comPtr, int slot) where T : class {
    IntPtr vt = Marshal.ReadIntPtr(comPtr);
    IntPtr fn = Marshal.ReadIntPtr(vt, slot * IntPtr.Size);
    return Marshal.GetDelegateForFunctionPointer(fn, typeof(T)) as T;
  }

  private static readonly Guid IID_IDXGIDevice = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
  private static readonly Guid IID_IGraphicsCaptureItemInterop = new Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356");
  private static readonly Guid IID_IGraphicsCaptureItem = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
  private static readonly Guid IID_IFramePoolStatics2 = new Guid("589B103F-6BBC-5DF5-A991-02E28B3B66D5");
  private static readonly Guid IID_IGraphicsCaptureSession2 = new Guid("2C39AE40-7D2E-5044-804E-8B6799D4CF9E");
  private static readonly Guid IID_IGraphicsCaptureSession3 = new Guid("F2CDD966-22AE-5EA1-9596-3A289344C3BE");
  private static readonly Guid IID_IClosable = new Guid("30D5A829-7FA4-4026-83BB-D75BAE4EA99E");
  private static readonly Guid IID_IDxgiAccess = new Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1");
  private static readonly Guid IID_ID3D11Texture2D = new Guid("6F15AAF2-D208-4E89-9AB4-489535D34F9C");

  private static IntPtr _wgcD3dDev = IntPtr.Zero;
  private static IntPtr _wgcD3dCtx = IntPtr.Zero;
  private static IntPtr _wgcWinrtDev = IntPtr.Zero;
  private static IntPtr _wgcHwnd = IntPtr.Zero;
  private static IntPtr _wgcItem = IntPtr.Zero;
  private static IntPtr _wgcPool = IntPtr.Zero;
  private static IntPtr _wgcSession = IntPtr.Zero;
  private static SizeInt32 _wgcPoolSize;
  private static IntPtr _wgcStaging = IntPtr.Zero;
  private static uint _wgcStagingW = 0, _wgcStagingH = 0;
  private static BgCaptureResult _wgcLastCache = null;
  private static long _wgcLastCacheTick = 0;
  private static bool _wgcDisabled = false;

  public static void InvalidateWgcCache() {
    _wgcLastCache = null;
    _wgcLastCacheTick = 0;
  }

  private static void SafeCloseRelease(ref IntPtr ptr) {
    if (ptr == IntPtr.Zero) return;
    try {
      Guid cid = IID_IClosable;
      IntPtr closable;
      if (Marshal.QueryInterface(ptr, ref cid, out closable) == 0 && closable != IntPtr.Zero) {
        try { VTable<CloseDel>(closable, 6)(closable); } catch {}
        Marshal.Release(closable);
      }
      Marshal.Release(ptr);
    } catch {}
    ptr = IntPtr.Zero;
  }

  public static void ResetWgcSession() {
    InvalidateWgcCache();
    SafeCloseRelease(ref _wgcSession);
    SafeCloseRelease(ref _wgcPool);
    if (_wgcItem != IntPtr.Zero) { try { Marshal.Release(_wgcItem); } catch {} _wgcItem = IntPtr.Zero; }
    if (_wgcStaging != IntPtr.Zero) { try { Marshal.Release(_wgcStaging); } catch {} _wgcStaging = IntPtr.Zero; _wgcStagingW = 0; _wgcStagingH = 0; }
    _wgcHwnd = IntPtr.Zero;
  }

  // Called once when the worker exits: return the capture session and the D3D11 device to the system
  public static void ReleaseAll() {
    ResetWgcSession();
    if (_wgcWinrtDev != IntPtr.Zero) { try { Marshal.Release(_wgcWinrtDev); } catch {} _wgcWinrtDev = IntPtr.Zero; }
    if (_wgcD3dCtx != IntPtr.Zero) { try { Marshal.Release(_wgcD3dCtx); } catch {} _wgcD3dCtx = IntPtr.Zero; }
    if (_wgcD3dDev != IntPtr.Zero) { try { Marshal.Release(_wgcD3dDev); } catch {} _wgcD3dDev = IntPtr.Zero; }
  }

  private static bool EnsureWgcSession(IntPtr topHwnd) {
    if (_wgcDisabled) return false;
    try {
      RoInitialize(1);
      if (_wgcD3dDev == IntPtr.Zero || _wgcWinrtDev == IntPtr.Zero) {
        int fl;
        int hr0 = D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out _wgcD3dDev, out fl, out _wgcD3dCtx);
        if (hr0 != 0) { ReleaseAll(); _wgcDisabled = true; return false; }
        Guid gDxgi = IID_IDXGIDevice;
        IntPtr dxgi;
        if (Marshal.QueryInterface(_wgcD3dDev, ref gDxgi, out dxgi) != 0) { ReleaseAll(); _wgcDisabled = true; return false; }
        int hr1 = CreateDirect3D11DeviceFromDXGIDevice(dxgi, out _wgcWinrtDev);
        Marshal.Release(dxgi);
        if (hr1 != 0) { ReleaseAll(); _wgcDisabled = true; return false; }
      }

      if (_wgcHwnd == topHwnd && _wgcPool != IntPtr.Zero && _wgcSession != IntPtr.Zero && IsWindow(topHwnd)) {
        SizeInt32 curSz;
        if (VTable<GetSizeDel>(_wgcItem, 7)(_wgcItem, out curSz) == 0 && curSz.Width > 0 && curSz.Height > 0) {
          if (curSz.Width != _wgcPoolSize.Width || curSz.Height != _wgcPoolSize.Height) {
            int hrRec = VTable<RecreatePoolDel>(_wgcPool, 6)(_wgcPool, _wgcWinrtDev, 87, 2, curSz);
            if (hrRec == 0) {
              _wgcPoolSize = curSz;
              InvalidateWgcCache();
              return true;
            }
            // Fall through to full reset if Recreate fails (e.g. device lost)
          } else {
            return true;
          }
        }
      }

      ResetWgcSession();
      IntPtr hstr;
      string clsItem = "Windows.Graphics.Capture.GraphicsCaptureItem";
      WindowsCreateString(clsItem, (uint)clsItem.Length, out hstr);
      Guid iidInterop = IID_IGraphicsCaptureItemInterop;
      IntPtr interopFactory;
      int hr = RoGetActivationFactory(hstr, ref iidInterop, out interopFactory);
      WindowsDeleteString(hstr);
      if (hr != 0) { _wgcDisabled = true; return false; }

      Guid iidItem = IID_IGraphicsCaptureItem;
      hr = VTable<CreateForWindowDel>(interopFactory, 3)(interopFactory, topHwnd, ref iidItem, out _wgcItem);
      Marshal.Release(interopFactory);
      if (hr != 0 || _wgcItem == IntPtr.Zero) return false;

      SizeInt32 sz;
      hr = VTable<GetSizeDel>(_wgcItem, 7)(_wgcItem, out sz);
      if (hr != 0 || sz.Width <= 0 || sz.Height <= 0) { ResetWgcSession(); return false; }

      string clsPool = "Windows.Graphics.Capture.Direct3D11CaptureFramePool";
      WindowsCreateString(clsPool, (uint)clsPool.Length, out hstr);
      Guid iidStatics2 = IID_IFramePoolStatics2;
      IntPtr poolFactory;
      hr = RoGetActivationFactory(hstr, ref iidStatics2, out poolFactory);
      WindowsDeleteString(hstr);
      if (hr != 0) { ResetWgcSession(); _wgcDisabled = true; return false; }

      hr = VTable<CreateFreeThreadedDel>(poolFactory, 6)(poolFactory, _wgcWinrtDev, 87, 2, sz, out _wgcPool);
      Marshal.Release(poolFactory);
      if (hr != 0 || _wgcPool == IntPtr.Zero) { ResetWgcSession(); return false; }
      _wgcPoolSize = sz;

      hr = VTable<CreateCaptureSessionDel>(_wgcPool, 10)(_wgcPool, _wgcItem, out _wgcSession);
      if (hr != 0 || _wgcSession == IntPtr.Zero) { ResetWgcSession(); return false; }

      Guid g2 = IID_IGraphicsCaptureSession2;
      IntPtr s2;
      if (Marshal.QueryInterface(_wgcSession, ref g2, out s2) == 0 && s2 != IntPtr.Zero) {
        try { VTable<PutBoolDel>(s2, 7)(s2, false); } catch {}
        Marshal.Release(s2);
      }
      Guid g3 = IID_IGraphicsCaptureSession3;
      IntPtr s3;
      if (Marshal.QueryInterface(_wgcSession, ref g3, out s3) == 0 && s3 != IntPtr.Zero) {
        try { VTable<PutBoolDel>(s3, 7)(s3, false); } catch {}
        Marshal.Release(s3);
      }

      hr = VTable<StartCaptureDel>(_wgcSession, 6)(_wgcSession);
      if (hr != 0) { ResetWgcSession(); return false; }
      _wgcHwnd = topHwnd;
      return true;
    } catch {
      ResetWgcSession();
      return false;
    }
  }

  private static BgCaptureResult EncodeBitmapResult(Bitmap srcBmp, int cw, int ch, int maxWidth, string backend) {
    int outW = cw;
    int outH = ch;
    if (maxWidth > 0 && cw > maxWidth) {
      outW = maxWidth;
      outH = Math.Max(1, (int)Math.Round((double)ch * maxWidth / cw));
    }
    Bitmap targetBmp = srcBmp;
    Bitmap scaledBmp = null;
    if (outW != cw || outH != ch) {
      scaledBmp = new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
      using (var sg = Graphics.FromImage(scaledBmp)) {
        sg.InterpolationMode = InterpolationMode.HighQualityBicubic;
        sg.DrawImage(srcBmp, 0, 0, outW, outH);
      }
      targetBmp = scaledBmp;
    }
    try {
      int nonBlack = 0, nonWhite = 0, samples = 0;
      int stepX = Math.Max(1, outW / 20);
      int stepY = Math.Max(1, outH / 12);
      for (int y = stepY; y < outH - stepY; y += stepY) {
        for (int x = stepX; x < outW - stepX; x += stepX) {
          Color c = targetBmp.GetPixel(x, y);
          samples++;
          if (c.R > 12 || c.G > 12 || c.B > 12) nonBlack++;
          if (c.R < 243 || c.G < 243 || c.B < 243) nonWhite++;
        }
      }
      bool isBlack = samples > 0 && (((double)nonBlack / samples) < 0.03 || ((double)nonWhite / samples) < 0.03);
      using (var ms = new MemoryStream()) {
        ImageCodecInfo jpgCodec = null;
        foreach (var codec in ImageCodecInfo.GetImageEncoders()) {
          if (codec.MimeType == "image/jpeg") { jpgCodec = codec; break; }
        }
        if (jpgCodec != null) {
          using (var ep = new EncoderParameters(1))
          using (var param = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 95L)) {
            ep.Param[0] = param;
            targetBmp.Save(ms, jpgCodec, ep);
          }
        } else {
          targetBmp.Save(ms, ImageFormat.Jpeg);
        }
        return new BgCaptureResult {
          B64 = Convert.ToBase64String(ms.ToArray()),
          Width = outW,
          Height = outH,
          IsBlack = isBlack,
          Backend = backend
        };
      }
    } finally {
      if (scaledBmp != null) scaledBmp.Dispose();
    }
  }

  public static BgCaptureResult CaptureWindowWgc(IntPtr topHwnd, IntPtr renderHwnd, int maxWidth) {
    try {
      if (!EnsureWgcSession(topHwnd)) return null;
      IntPtr latest = IntPtr.Zero;
      int maxWaitSteps = (_wgcLastCache != null) ? 4 : 18;
      for (int w = 0; w < maxWaitSteps; w++) {
        IntPtr f;
        while (VTable<TryGetNextFrameDel>(_wgcPool, 7)(_wgcPool, out f) == 0 && f != IntPtr.Zero) {
          if (latest != IntPtr.Zero) SafeCloseRelease(ref latest);
          latest = f;
        }
        if (latest != IntPtr.Zero) break;
        System.Threading.Thread.Sleep(8);
      }
      if (latest == IntPtr.Zero) {
        if (_wgcLastCache != null && ((DateTime.UtcNow.Ticks - _wgcLastCacheTick) < 1200L * TimeSpan.TicksPerMillisecond)) {
          return _wgcLastCache;
        }
        return null;
      }

      IntPtr surf = IntPtr.Zero, acc = IntPtr.Zero, tex = IntPtr.Zero;
      try {
        if (VTable<GetSurfaceDel>(latest, 6)(latest, out surf) != 0 || surf == IntPtr.Zero) return null;
        Guid gAcc = IID_IDxgiAccess;
        if (Marshal.QueryInterface(surf, ref gAcc, out acc) != 0 || acc == IntPtr.Zero) return null;
        Guid gTex = IID_ID3D11Texture2D;
        if (VTable<GetInterfaceDel>(acc, 3)(acc, ref gTex, out tex) != 0 || tex == IntPtr.Zero) return null;

        D3D11_TEXTURE2D_DESC desc;
        VTable<GetTexDescDel>(tex, 10)(tex, out desc);
        if (desc.Width < 100 || desc.Height < 100) return null;

        // Crop client area on the GPU so titlebars/borders are stripped with zero CPU overhead
        int[] outer = GetWindowOuterBounds(topHwnd);
        int[] cli = GetWindowClientBounds(renderHwnd != IntPtr.Zero ? renderHwnd : topHwnd);
        int cropX = 0, cropY = 0;
        uint cw = desc.Width, ch = desc.Height;
        if (outer != null && cli != null && cli[2] >= 100 && cli[3] >= 100) {
          cropX = Math.Max(0, cli[0] - outer[0]);
          cropY = Math.Max(0, cli[1] - outer[1]);
          if (cropX + 100 <= (int)desc.Width && cropY + 100 <= (int)desc.Height) {
            cw = (uint)Math.Max(100, Math.Min((int)desc.Width - cropX, cli[2]));
            ch = (uint)Math.Max(100, Math.Min((int)desc.Height - cropY, cli[3]));
          } else {
            cropX = 0; cropY = 0;
          }
        }

        if (_wgcStaging == IntPtr.Zero || _wgcStagingW != cw || _wgcStagingH != ch) {
          if (_wgcStaging != IntPtr.Zero) { Marshal.Release(_wgcStaging); _wgcStaging = IntPtr.Zero; }
          var sdesc = new D3D11_TEXTURE2D_DESC {
            Width = cw, Height = ch, MipLevels = 1, ArraySize = 1,
            Format = desc.Format, SampleCount = 1, SampleQuality = 0,
            Usage = 3, BindFlags = 0, CPUAccessFlags = 0x20000, MiscFlags = 0
          };
          if (VTable<CreateTexture2DDel>(_wgcD3dDev, 5)(_wgcD3dDev, ref sdesc, IntPtr.Zero, out _wgcStaging) != 0) {
            ReleaseAll();
            return null;
          }
          _wgcStagingW = cw; _wgcStagingH = ch;
        }

        var box = new D3D11_BOX { left = (uint)cropX, top = (uint)cropY, front = 0, right = (uint)cropX + cw, bottom = (uint)cropY + ch, back = 1 };
        VTable<CopySubresourceRegionDel>(_wgcD3dCtx, 46)(_wgcD3dCtx, _wgcStaging, 0, 0, 0, 0, tex, 0, ref box);

        D3D11_MAPPED_SUBRESOURCE mapped;
        if (VTable<MapDel>(_wgcD3dCtx, 14)(_wgcD3dCtx, _wgcStaging, 0, 1, 0, out mapped) != 0 || mapped.pData == IntPtr.Zero) {
          ReleaseAll();
          return null;
        }
        try {
          using (var bmp = new Bitmap((int)cw, (int)ch, PixelFormat.Format32bppArgb)) {
            var bd = bmp.LockBits(new Rectangle(0, 0, (int)cw, (int)ch), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            try {
              int rowBytes = (int)cw * 4;
              byte[] rowBuf = new byte[rowBytes];
              for (int y = 0; y < (int)ch; y++) {
                Marshal.Copy(IntPtr.Add(mapped.pData, y * (int)mapped.RowPitch), rowBuf, 0, rowBytes);
                Marshal.Copy(rowBuf, 0, IntPtr.Add(bd.Scan0, y * bd.Stride), rowBytes);
              }
            } finally {
              bmp.UnlockBits(bd);
            }
            var res = EncodeBitmapResult(bmp, (int)cw, (int)ch, maxWidth, "wgc");
            if (!res.IsBlack) {
              _wgcLastCache = res;
              _wgcLastCacheTick = DateTime.UtcNow.Ticks;
            }
            return res;
          }
        } finally {
          VTable<UnmapDel>(_wgcD3dCtx, 15)(_wgcD3dCtx, _wgcStaging, 0);
        }
      } finally {
        if (tex != IntPtr.Zero) Marshal.Release(tex);
        if (acc != IntPtr.Zero) Marshal.Release(acc);
        if (surf != IntPtr.Zero) Marshal.Release(surf);
        SafeCloseRelease(ref latest);
      }
    } catch {
      ReleaseAll();
      return null;
    }
  }

  // Fallback: Capture an occluded background window via DWM PrintWindow(PW_RENDERFULLCONTENT)
  public static BgCaptureResult CaptureWindowBg(IntPtr hWnd, int maxWidth) {
    RECT rc;
    if (!GetClientRect(hWnd, out rc)) return null;
    int cw = rc.Right - rc.Left;
    int ch = rc.Bottom - rc.Top;
    if (cw < 100 || ch < 100) return null;

    using (var fullBmp = new Bitmap(cw, ch, PixelFormat.Format32bppArgb)) {
      bool captured = false;
      using (var g = Graphics.FromImage(fullBmp)) {
        IntPtr hdc = g.GetHdc();
        try {
          captured = PrintWindow(hWnd, hdc, PW_CLIENTONLY | PW_RENDERFULLCONTENT);
          if (!captured) captured = PrintWindow(hWnd, hdc, PW_RENDERFULLCONTENT);
        } finally {
          g.ReleaseHdc(hdc);
        }
      }
      if (!captured) return null;
      return EncodeBitmapResult(fullBmp, cw, ch, maxWidth, "printwindow");
    }
  }
}
"@

[void][Win32Input]::SetProcessDPIAware()
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
[Console]::Out.WriteLine((@{ ready = $true; isAdmin = $isAdmin } | ConvertTo-Json -Compress))
[Console]::Out.Flush()

$boundTopHwnd = [IntPtr]::Zero
$boundMsgHwnd = [IntPtr]::Zero
$boundRect = $null
$savedFocusHwnd = [IntPtr]::Zero
$inputMode = "seize"
$coordSpace = "client"

# Convert 0..1 ratio coords into absolute screen coords (tx,ty) and game client coords (cx,cy)
# space = client (frame is PrintWindow client area) / screen (frame is whole primary screen) / window (frame is window capture incl. title bar)
function Resolve-Target([double]$rx, [double]$ry, [string]$space, [int]$fallbackX, [int]$fallbackY) {
  if ($script:boundMsgHwnd -ne [IntPtr]::Zero -and [Win32Input]::IsWindow($script:boundMsgHwnd)) {
    # Re-read client bounds on every action so moving the game window after binding does not misplace clicks
    $fresh = [Win32Input]::GetWindowClientBounds($script:boundMsgHwnd)
    if ($null -ne $fresh) { $script:boundRect = $fresh }
  }
  $rc = $script:boundRect
  if ([string]::IsNullOrEmpty($space)) { $space = $script:coordSpace }
  if ($space -eq "screen") {
    $tx = [int][Math]::Round([Win32Input]::GetSystemMetrics(0) * $rx)
    $ty = [int][Math]::Round([Win32Input]::GetSystemMetrics(1) * $ry)
  } elseif ($space -eq "window" -and $script:boundTopHwnd -ne [IntPtr]::Zero) {
    $ob = [Win32Input]::GetWindowOuterBounds($script:boundTopHwnd)
    if ($null -eq $ob) { $ob = $rc }
    $tx = [int][Math]::Round($ob[0] + $ob[2] * $rx)
    $ty = [int][Math]::Round($ob[1] + $ob[3] * $ry)
  } elseif ($null -ne $rc) {
    $tx = [int][Math]::Round($rc[0] + $rc[2] * $rx)
    $ty = [int][Math]::Round($rc[1] + $rc[3] * $ry)
  } else {
    $tx = $fallbackX; $ty = $fallbackY
  }
  if ($null -ne $rc) { $cx = $tx - $rc[0]; $cy = $ty - $rc[1] } else { $cx = $tx; $cy = $ty }
  return @($tx, $ty, $cx, $cy)
}

# stdin closes (app exit / parent died) -> loop ends -> finally returns capture and D3D resources
try {
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  $reqId = 0
  try {
    $req = $line | ConvertFrom-Json
    $reqId = $req.id
    $act = [string]$req.action

    $pt = New-Object Win32Input+POINT
    [void][Win32Input]::GetCursorPos([ref]$pt)

    $isMsgMode = ($inputMode -in @("postmsg", "sendmsg", "postmsg_cursor", "sendmsg_cursor"))
    $useSend = ($inputMode -in @("sendmsg", "sendmsg_cursor"))
    $moveCursor = ($inputMode -in @("postmsg_cursor", "sendmsg_cursor"))

    if ($act -eq "setMode") {
      $m = [string]$req.mode
      if ($m -in @("seize", "postmsg", "sendmsg", "postmsg_cursor", "sendmsg_cursor")) { $inputMode = $m }
      $resp = @{ id = $reqId; ok = $true; mode = $inputMode; isAdmin = $isAdmin }
    } elseif ($act -eq "clientCrop") {
      # Where the game client area sits inside a "screen" or "window" capture, as 0..1 ratios
      $title = if ($req.title) { [string]$req.title } else { "AzurPromilia" }
      $top = $boundTopHwnd
      if ($top -eq [IntPtr]::Zero -or -not [Win32Input]::IsWindow($top)) { $top = [Win32Input]::FindWindowByTitleSubstr($title) }
      if ($top -eq [IntPtr]::Zero) {
        $resp = @{ id = $reqId; ok = $false; error = "Window not found: $title" }
      } else {
        $render = [Win32Input]::ResolveRenderChild($top)
        $cb = [Win32Input]::GetWindowClientBounds($render)
        if ([string]$req.space -eq "window") {
          $ref = [Win32Input]::GetWindowOuterBounds($top)
        } else {
          $ref = @(0, 0, [Win32Input]::GetSystemMetrics(0), [Win32Input]::GetSystemMetrics(1))
        }
        if ($null -eq $cb -or $null -eq $ref -or $ref[2] -le 0 -or $ref[3] -le 0) {
          $resp = @{ id = $reqId; ok = $false; error = "Cannot read window bounds" }
        } else {
          $resp = @{
            id = $reqId; ok = $true
            x = ($cb[0] - $ref[0]) / [double]$ref[2]; y = ($cb[1] - $ref[1]) / [double]$ref[3]
            w = $cb[2] / [double]$ref[2]; h = $cb[3] / [double]$ref[3]
            isIconic = [Win32Input]::IsIconic($top)
          }
        }
      }
    } elseif ($act -eq "setSpace") {
      $sp = [string]$req.space
      if ($sp -in @("client", "screen", "window")) { $coordSpace = $sp }
      $resp = @{ id = $reqId; ok = $true; space = $coordSpace }
    } elseif ($act -eq "bind") {
      $title = [string]$req.title
      $hwnd = [Win32Input]::FindWindowByTitleSubstr($title)
      if ($hwnd -ne [IntPtr]::Zero) {
        $renderHwnd = [Win32Input]::ResolveRenderChild($hwnd)
        $bounds = [Win32Input]::GetWindowClientBounds($renderHwnd)
        if ($null -ne $bounds) {
          $boundTopHwnd = $hwnd
          $boundMsgHwnd = $renderHwnd
          $boundRect = $bounds
          if ($req.focus -and ($inputMode -notin @("postmsg", "sendmsg"))) {
            [void][Win32Input]::SetForegroundWindow($hwnd)
          }
          $resp = @{
            id = $reqId; ok = $true; bound = $true; isAdmin = $isAdmin; mode = $inputMode
            className = [Win32Input]::GetWinClass($renderHwnd)
            windowTitle = [Win32Input]::GetWinTitle($hwnd)
            left = $bounds[0]; top = $bounds[1]; width = $bounds[2]; height = $bounds[3]
          }
        } else {
          $boundTopHwnd = [IntPtr]::Zero; $boundMsgHwnd = [IntPtr]::Zero; $boundRect = $null
          $resp = @{ id = $reqId; ok = $true; bound = $false; isAdmin = $isAdmin }
        }
      } else {
        $boundTopHwnd = [IntPtr]::Zero; $boundMsgHwnd = [IntPtr]::Zero; $boundRect = $null
        $resp = @{ id = $reqId; ok = $true; bound = $false; isAdmin = $isAdmin }
      }
    } elseif ($act -eq "unbind") {
      $boundTopHwnd = [IntPtr]::Zero; $boundMsgHwnd = [IntPtr]::Zero; $boundRect = $null
      [Win32Input]::ResetWgcSession()
      $resp = @{ id = $reqId; ok = $true; isAdmin = $isAdmin }
    } elseif ($act -eq "releaseCapture") {
      [Win32Input]::ResetWgcSession()
      [GC]::Collect()
      $resp = @{ id = $reqId; ok = $true; released = $true }
    } elseif ($act -eq "shutdown") {
      $resp = @{ id = $reqId; ok = $true; shuttingDown = $true }
      [Console]::Out.WriteLine(($resp | ConvertTo-Json -Compress))
      [Console]::Out.Flush()
      break
    } elseif ($act -eq "pos") {
      $resp = @{ id = $reqId; ok = $true; x = $pt.X; y = $pt.Y; isAdmin = $isAdmin; mode = $inputMode }
    } elseif ($act -eq "click") {
      $tx = [int]$req.x; $ty = [int]$req.y
      $cx = $tx; $cy = $ty
      if ($null -ne $req.rx -and $null -ne $req.ry) {
        $t = Resolve-Target ([double]$req.rx) ([double]$req.ry) ([string]$req.space) $tx $ty
        $tx = $t[0]; $ty = $t[1]; $cx = $t[2]; $cy = $t[3]
      }
      $sent = 2
      if ($isMsgMode -and $boundMsgHwnd -ne [IntPtr]::Zero) {
        [Win32Input]::ClickMsg($boundTopHwnd, $boundMsgHwnd, $cx, $cy, $tx, $ty, $useSend, $moveCursor)
      } else {
        $sent = [Win32Input]::ClickSeize($tx, $ty)
      }
      [Win32Input]::InvalidateWgcCache()
      [void][Win32Input]::GetCursorPos([ref]$pt)
      $resp = @{ id = $reqId; ok = $true; x = $pt.X; y = $pt.Y; tx = $tx; ty = $ty; sent = $sent; mode = $inputMode }
    } elseif ($act -eq "drag") {
      $x1 = [int]$req.x1; $y1 = [int]$req.y1; $x2 = [int]$req.x2; $y2 = [int]$req.y2
      $cx1 = $x1; $cy1 = $y1; $cx2 = $x2; $cy2 = $y2
      if ($null -ne $req.rx1) {
        $t1 = Resolve-Target ([double]$req.rx1) ([double]$req.ry1) ([string]$req.space) $x1 $y1
        $t2 = Resolve-Target ([double]$req.rx2) ([double]$req.ry2) ([string]$req.space) $x2 $y2
        $x1 = $t1[0]; $y1 = $t1[1]; $cx1 = $t1[2]; $cy1 = $t1[3]
        $x2 = $t2[0]; $y2 = $t2[1]; $cx2 = $t2[2]; $cy2 = $t2[3]
      }
      $steps = if ($req.steps) { [int]$req.steps } else { 26 }
      if ($isMsgMode -and $boundMsgHwnd -ne [IntPtr]::Zero) {
        [Win32Input]::DragMsg($boundTopHwnd, $boundMsgHwnd, $cx1, $cy1, $cx2, $cy2, $x1, $y1, $x2, $y2, $steps, $useSend, $moveCursor)
      } else {
        [Win32Input]::DragSeize($x1, $y1, $x2, $y2, $steps)
      }
      [Win32Input]::InvalidateWgcCache()
      [void][Win32Input]::GetCursorPos([ref]$pt)
      $resp = @{ id = $reqId; ok = $true; x = $pt.X; y = $pt.Y; mode = $inputMode }
    } elseif ($act -eq "wheel") {
      $tx = [int]$req.x; $ty = [int]$req.y
      $cx = $tx; $cy = $ty
      if ($null -ne $req.rx) {
        $t = Resolve-Target ([double]$req.rx) ([double]$req.ry) ([string]$req.space) $tx $ty
        $tx = $t[0]; $ty = $t[1]; $cx = $t[2]; $cy = $t[3]
      }
      if ($isMsgMode -and $boundMsgHwnd -ne [IntPtr]::Zero) {
        [Win32Input]::ScrollMsg($boundTopHwnd, $boundMsgHwnd, $cx, $cy, $tx, $ty, [int]$req.delta, $useSend, $moveCursor)
      } else {
        [Win32Input]::ScrollSeize($tx, $ty, [int]$req.delta)
      }
      [Win32Input]::InvalidateWgcCache()
      [void][Win32Input]::GetCursorPos([ref]$pt)
      $resp = @{ id = $reqId; ok = $true; x = $pt.X; y = $pt.Y; mode = $inputMode }
    } elseif ($act -eq "key") {
      $sent = 2
      $flashed = $false
      if ($moveCursor -and $boundTopHwnd -ne [IntPtr]::Zero) {
        # Unity ignores posted key messages while unfocused (tested 2026-12-03), so the *_cursor
        # background modes flash the game to the front for ~0.3s, press the key, then hand focus back.
        $prevFg = [Win32Input]::GetForegroundWindow()
        if ($prevFg -ne $boundTopHwnd) {
          [void][Win32Input]::SetForegroundWindow($boundTopHwnd)
          Start-Sleep -Milliseconds 140
          $sent = [Win32Input]::KeySeize([uint16]$req.vk)
          Start-Sleep -Milliseconds 120
          if ([Win32Input]::IsWindow($prevFg)) { [void][Win32Input]::SetForegroundWindow($prevFg) }
          $flashed = $true
        } else {
          $sent = [Win32Input]::KeySeize([uint16]$req.vk)
        }
      } elseif ($isMsgMode -and $boundMsgHwnd -ne [IntPtr]::Zero) {
        [Win32Input]::KeyMsg($boundTopHwnd, $boundMsgHwnd, [uint16]$req.vk, $useSend)
      } else {
        $sent = [Win32Input]::KeySeize([uint16]$req.vk)
      }
      [Win32Input]::InvalidateWgcCache()
      $resp = @{ id = $reqId; ok = $true; sent = $sent; mode = $inputMode; flashed = $flashed }
    } elseif ($act -eq "saveFocus") {
      $savedFocusHwnd = [Win32Input]::GetForegroundWindow()
      $resp = @{ id = $reqId; ok = $true; hasSaved = ($savedFocusHwnd -ne [IntPtr]::Zero) }
    } elseif ($act -eq "restoreFocus") {
      $restored = $false
      if ($savedFocusHwnd -ne [IntPtr]::Zero -and [Win32Input]::IsWindow($savedFocusHwnd)) {
        $restored = [Win32Input]::SetForegroundWindow($savedFocusHwnd)
      }
      $resp = @{ id = $reqId; ok = $true; restored = $restored }
    } elseif ($act -eq "captureBg") {
      $sw = [System.Diagnostics.Stopwatch]::StartNew()
      $title = if ($req.title) { [string]$req.title } else { "AzurPromilia" }
      $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1920 }
      $targetHwnd = $boundTopHwnd
      if ($targetHwnd -eq [IntPtr]::Zero -or -not [Win32Input]::IsWindow($targetHwnd)) {
        $targetHwnd = [Win32Input]::FindWindowByTitleSubstr($title)
      }
      if ($targetHwnd -eq [IntPtr]::Zero) {
        $resp = @{ id = $reqId; ok = $false; error = "Window not found: $title" }
      } elseif ([Win32Input]::IsIconic($targetHwnd)) {
        $resp = @{ id = $reqId; ok = $false; isMinimized = $true; windowTitle = [Win32Input]::GetWinTitle($targetHwnd); error = "Game window is minimized (do not minimize, only cover with other windows)" }
      } else {
        $fg = [Win32Input]::GetForegroundWindow()
        $isFg = ($fg -eq $targetHwnd)
        $renderHwnd = [Win32Input]::ResolveRenderChild($targetHwnd)
        # Prefer GPU-accelerated Windows Graphics Capture (WGC); fall back to DWM PrintWindow if unavailable/blank
        $cap = [Win32Input]::CaptureWindowWgc($targetHwnd, $renderHwnd, $maxW)
        if ($null -eq $cap -or $cap.IsBlack) {
          $cap = [Win32Input]::CaptureWindowBg($renderHwnd, $maxW)
        }
        if ($null -eq $cap -and $renderHwnd -ne $targetHwnd) {
          $cap = [Win32Input]::CaptureWindowBg($targetHwnd, $maxW)
        }
        $sw.Stop()
        if ($null -ne $cap) {
          $resp = @{
            id = $reqId; ok = $true
            dataUrl = "data:image/jpeg;base64," + $cap.B64
            width = $cap.Width; height = $cap.Height
            isBlack = $cap.IsBlack; isForeground = $isFg; isMinimized = $false
            captureBackend = $cap.Backend
            windowTitle = [Win32Input]::GetWinTitle($targetHwnd)
            elapsedMs = [int]$sw.ElapsedMilliseconds
          }
        } else {
          $resp = @{ id = $reqId; ok = $false; isForeground = $isFg; error = "WGC and PrintWindow capture failed" }
        }
      }
    } else {
      throw "Unknown action: $act"
    }

    [Console]::Out.WriteLine(($resp | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
  } catch {
    if ($reqId -eq 0 -and $line -match '"id"\s*:\s*(\d+)') { $reqId = [int]$Matches[1] }
    $errResp = @{ id = $reqId; ok = $false; error = $_.Exception.Message }
    [Console]::Out.WriteLine(($errResp | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
  }
}
} finally {
  [Win32Input]::ReleaseAll()
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
