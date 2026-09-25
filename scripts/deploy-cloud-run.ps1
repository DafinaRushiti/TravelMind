param(
  [Parameter(Mandatory = $true)][string]$ProjectId,
  [Parameter(Mandatory = $true)][string]$Region,
  [Parameter(Mandatory = $true)][string]$Image,
  [Parameter(Mandatory = $true)][string]$ClientUrl
)

$ErrorActionPreference = 'Stop'
$origin = [Uri]$ClientUrl
if ($origin.Scheme -ne 'https' -or $origin.AbsolutePath -ne '/' -or $origin.Query -or $origin.Fragment) {
  throw 'ClientUrl must be an HTTPS origin without a path, query, or fragment.'
}

gcloud run deploy travelmind-api `
  --project $ProjectId `
  --region $Region `
  --image $Image `
  --allow-unauthenticated `
  --port 3000 `
  --min-instances 0 `
  --max-instances 2 `
  --concurrency 20 `
  --timeout 120s `
  --cpu 1 `
  --memory 512Mi `
  --update-env-vars "CLIENT_URL=$ClientUrl"

if ($LASTEXITCODE -ne 0) { throw 'Cloud Run deployment failed.' }
