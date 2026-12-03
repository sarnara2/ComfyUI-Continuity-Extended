# Restore only the Explorer window for the requested path. The helper console
# stays hidden; no synthetic keystrokes or global focus settings are used.
$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath($env:CONTINUITY_REVEAL_FOLDER)
if (-not [IO.Directory]::Exists($target)) { exit 2 }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ContinuityFolderWindow {
    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr window, int state);
    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr window, IntPtr after,
        int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    public static extern int GetWindowLong(IntPtr window, int index);
}
'@

function Find-FolderWindow($shell, [string]$path) {
    $windows = $shell.Windows()
    try {
        foreach ($window in $windows) {
            try {
                if ([IO.Path]::GetFileName([string]$window.FullName) -ine 'explorer.exe') { continue }
                $shown = [IO.Path]::GetFullPath([string]$window.Document.Folder.Self.Path).TrimEnd('\')
                if ([string]::Equals($shown, $path.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) {
                    return [IntPtr][long]$window.HWND
                }
            } catch { # A Shell window may close or navigate while enumerating.
            } finally {
                if ($null -ne $window -and [Runtime.InteropServices.Marshal]::IsComObject($window)) {
                    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($window)
                }
            }
        }
    } finally {
        if ($null -ne $windows -and [Runtime.InteropServices.Marshal]::IsComObject($windows)) {
            [void][Runtime.InteropServices.Marshal]::ReleaseComObject($windows)
        }
    }
    return [IntPtr]::Zero
}

function Show-FolderWindow([IntPtr]$window) {
    # SW_RESTORE for minimized windows only; keep a maximized window maximized.
    $state = if ([ContinuityFolderWindow]::IsIconic($window)) { 9 } else { 5 }
    [void][ContinuityFolderWindow]::ShowWindowAsync($window, $state)
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (-not [ContinuityFolderWindow]::IsIconic($window) -and
            [ContinuityFolderWindow]::IsWindowVisible($window)) { break }
        Start-Sleep -Milliseconds 50
    }
    # Keep size/location. Windows may deny keyboard foreground activation from
    # a server process. A brief z-order raise still makes the requested window
    # visible; always remove OUR temporary topmost flag afterwards.
    $flags = 0x4043 # SWP_ASYNCWINDOWPOS | SWP_NOSIZE | SWP_NOMOVE | SWP_SHOWWINDOW
    [void][ContinuityFolderWindow]::SetWindowPos($window, [IntPtr]::Zero, 0, 0, 0, 0, $flags)
    if (-not [ContinuityFolderWindow]::SetForegroundWindow($window)) {
        $wasTopmost = ([ContinuityFolderWindow]::GetWindowLong($window, -20) -band 8) -ne 0
        if (-not $wasTopmost) {
            try {
                [void][ContinuityFolderWindow]::SetWindowPos($window, [IntPtr](-1), 0, 0, 0, 0, $flags)
                [void][ContinuityFolderWindow]::SetForegroundWindow($window)
                Start-Sleep -Milliseconds 150
            } finally {
                $removed = [ContinuityFolderWindow]::SetWindowPos($window, [IntPtr](-2), 0, 0, 0, 0, $flags)
                if (-not $removed) {
                    [void][ContinuityFolderWindow]::SetWindowPos($window, [IntPtr](-2), 0, 0, 0, 0, $flags)
                }
            }
        }
    }
    if ([ContinuityFolderWindow]::IsIconic($window) -or
        -not [ContinuityFolderWindow]::IsWindowVisible($window)) {
        throw 'Explorer did not restore the requested folder window'
    }
}

$shell = New-Object -ComObject Shell.Application
try {
    $window = Find-FolderWindow $shell $target
    if ($window -eq [IntPtr]::Zero) {
        $shell.Open($target)
        $deadline = [DateTime]::UtcNow.AddSeconds(8)
        do {
            Start-Sleep -Milliseconds 100
            $window = Find-FolderWindow $shell $target
        } while ($window -eq [IntPtr]::Zero -and [DateTime]::UtcNow -lt $deadline)
    }
    if ($window -eq [IntPtr]::Zero) { exit 3 }
    Show-FolderWindow $window
} finally {
    if ($null -ne $shell) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
}
