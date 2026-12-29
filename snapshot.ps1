# Optional offline starter data for personal builds
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force assets/history | Out-Null
foreach($period in '1wk:5y','1d:1y','1m:5d','1h:1mo','1mo:max'){
 foreach($code in 'RUB','EUR','GBP','CHF','JPY','CNY','KZT','TRY','AED','THB','GEL'){
  $step,$range=$period.Split(':')
  $uri="https://query1.finance.yahoo.com/v8/finance/chart/USD$code=X?interval=$step&range=$range"
  try{
   $item=(Invoke-RestMethod $uri -UserAgent 'Mozilla/5.0 (Linux; Android) Strocur/1.0' -TimeoutSec 15).chart.result[0]
   if(!$item.meta.regularMarketPrice -or !$item.timestamp){throw 'Empty series'}
   $data=@{t=$item.timestamp;v=$item.indicators.quote[0].close;time=$item.meta.regularMarketTime;rate=$item.meta.regularMarketPrice}
   $file="assets/history/$code-$step.json"
   $data | ConvertTo-Json -Compress -Depth 5 | Set-Content $file -Encoding ascii
   Write-Output "$file $($item.timestamp.Count)"
  }catch{Write-Warning "$code $period $_"}
 }
}
