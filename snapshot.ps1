param([string[]]$Codes=@('RUB','EUR','GBP','CHF','JPY','CNY','KZT','TRY','AED','THB','GEL','CAD','AUD','SGD','NOK','SEK','BTC','ETH','LTC','XRP','BNB','SOL','DOGE'))
# Optional offline starter data for personal builds
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force assets/history | Out-Null
foreach($period in '1wk:5y','1d:1y','1m:5d','1h:1mo','1mo:max'){
 foreach($code in $Codes){
  $step,$range=$period.Split(':')
  $coin=$code -in 'BTC','ETH','LTC','XRP','BNB','SOL','DOGE'
  $symbol=if($coin){"$code-USD"}else{"USD$code=X"}
  $uri="https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=$step&range=$range"
  try{
   $item=(Invoke-RestMethod $uri -UserAgent 'Mozilla/5.0 (Linux; Android) Strocur/1.0' -TimeoutSec 15).chart.result[0]
   if(!$item.meta.regularMarketPrice -or !$item.timestamp){throw 'Empty series'}
   $data=@{t=$item.timestamp;v=$item.indicators.quote[0].close;time=$item.meta.regularMarketTime;rate=$item.meta.regularMarketPrice}
   if(!$coin -and $step -in '1d','1wk','1mo' -and @($data.v | Where-Object {$_ -gt 0}).Count -lt 3){
    $today=[DateTime]::UtcNow
    $from=switch($step){
     '1d' {$today.AddYears(-1).ToString('yyyy-MM-dd')}
     '1wk' {$today.AddYears(-5).ToString('yyyy-MM-dd')+'&group=week'}
     '1mo' {'1990-01-01&group=month'}
    }
    $rates=Invoke-RestMethod "https://api.frankfurter.dev/v2/rates?base=USD&quotes=$code&from=$from" -TimeoutSec 15
    if($rates.Count -lt 3){throw 'Insufficient history'}
    $data.t=@($rates | ForEach-Object {([DateTimeOffset]::Parse($_.date+'T00:00:00Z')).ToUnixTimeSeconds()})
    $data.v=$rates.rate
   }
   $file="assets/history/$code-$step.json"
   $data | ConvertTo-Json -Compress -Depth 5 | Set-Content $file -Encoding ascii
   Write-Output "$file $($data.t.Count)"
  }catch{Write-Warning "$code $period $_"}
 }
}
