# Run manually in the Windows account used for release builds.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$file=Join-Path $HOME '.strocur-signing/password.dpapi'
$secret=Get-Content -LiteralPath $file | ConvertTo-SecureString
$window=New-Object System.Windows.Forms.Form
$window.Text='Strocur | release.jks | strocur'
$window.Width=660
$window.Height=155
$window.StartPosition='CenterScreen'
$box=New-Object System.Windows.Forms.TextBox
$box.SetBounds(14,14,610,30)
$box.ReadOnly=$true
$box.UseSystemPasswordChar=$true
$box.Text=[Net.NetworkCredential]::new('', $secret).Password
$reveal=New-Object System.Windows.Forms.CheckBox
$reveal.SetBounds(14,55,580,30)
$reveal.Text='Show password for KeePass (select text and press Ctrl+C to copy)'
$reveal.Add_CheckedChanged({
 $box.UseSystemPasswordChar=!$reveal.Checked
 $box.Focus() | Out-Null
 $box.SelectAll()
})
$window.Controls.AddRange(@($box,$reveal))
try { [void]$window.ShowDialog() }
finally { $box.Clear(); $window.Dispose(); $secret.Dispose() }
