# Put the app online

The app is a folder of finished pages plus a small server that only uses what Node.js brings along.
The pages do everything except asking the language model, so there are two ways:

| | What you get |
|---|---|
| Google Cloud Run, Frankfurt | Everything, also the language model for the visitor's own files |
| Any web space (GitHub Pages, a USB stick) | Everything except asking the model live. The saved answers for the sample are there. Upload `dist`. |

On plain web space, links sent in a chat show no picture until its address is complete: in `index.html`
and `de/index.html`, change `content="/share-` to `content="https://<your address>/share-`. The server does
this on its own.

## Google Cloud Run without a payment method

This uses the [Starter Tier](https://docs.cloud.google.com/docs/starter-tier): no billing account, one
shared project per Google account, one region that was fixed with the first app, and at most
[two active web apps](https://cloud.google.com/blog/topics/developers-practitioners/the-starter-tier-for-google-ai-studio-explained)
at a time. There is no Cloud Build on this tier, so the app is built on your computer and uploaded
finished.

### 1. Build and collect the files

```bash
npm ci
npm test
npm run build

STAGE=$(mktemp -d)
mkdir -p "$STAGE/src"
cp package.json "$STAGE/"
cp -R dist server "$STAGE/"
cp -R src/ai src/engine src/words "$STAGE/src/"

cd "$STAGE" && node server/index.ts    # look at http://localhost:8080, stop with Ctrl+C
```

### 2. Upload it under an address of its own

Run this in the same folder. `--no-traffic` keeps a first look private to whoever knows the address;
for the very first upload of a new service Cloud Run needs traffic, so leave that line out then.

```bash
gcloud alpha run deploy reinschrift \
  --project=<PROJECT_ID> \
  --region=europe-west3 \
  --source=. \
  --no-build --run-upload --base-image=nodejs24 \
  --command=node --args=server/index.ts \
  --allow-unauthenticated \
  --max=1 --no-cpu-boost \
  --clear-labels \
  --no-traffic --tag=v1
```

### 3. Show it to everybody

```bash
gcloud run services update-traffic reinschrift \
  --project=<PROJECT_ID> --region=europe-west3 --to-latest
```

To go back, look up an older version and send the visitors there:

```bash
gcloud run revisions list --service=reinschrift \
  --project=<PROJECT_ID> --region=europe-west3

gcloud run services update-traffic reinschrift \
  --project=<PROJECT_ID> --region=europe-west3 --to-revisions=<REVISION>=100
```

### 4. Switch the language model on (optional, free)

Without this step the app never offers the model for a visitor's files and says so. The sample
shows saved answers either way.

1. In the Cloudflare dashboard, create an API token from the template *Workers AI* and copy the
   account ID.
2. Write both into a file **outside** the repository, `model.yaml`:

   ```yaml
   CLOUDFLARE_ACCOUNT_ID: "..."
   CLOUDFLARE_API_TOKEN: "..."
   ```

3. Hand it to the service and delete the file:

   ```bash
   gcloud run services update reinschrift \
     --project=<PROJECT_ID> --region=europe-west3 --env-vars-file=model.yaml
   rm model.yaml
   ```

Cloudflare gives every account 10,000 free "neurons" a day, for all apps together. One comment needs
about 6, reading 60 notes about 65. The server lets one visitor ask 10 times a minute and stops at
500 requests a day; `MODEL_DAILY_LIMIT` changes the second number, and 0 switches the model off.
Without a payment method at Cloudflare the worst that can happen is that the allowance of a day is gone.
The app then says so and carries on.

The token is a setting of the service: whoever can open the Google Cloud project can read it,
visitors cannot.

## A project with billing

Cloud Build can build the `Dockerfile` there:

```bash
gcloud run deploy reinschrift --project=<PROJECT_ID> --source=. \
  --region=europe-west3 --allow-unauthenticated --max-instances=1 --memory=512Mi
```
