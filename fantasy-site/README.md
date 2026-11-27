# Fantasy Rankings test site

Weekly NFL fantasy rankings (Yahoo default scoring, full PPR by default) built from live sportsbook player props.
`index.html` is the page; `api/rankings.js` is a Vercel function that pulls props from OddsBlaze and rosters from ESPN.

## Deploy on Vercel (free)
1. Go to vercel.com, sign in with GitHub, click **Add New → Project**, and import `Combo-Scanner`.
2. Set **Root Directory** to `fantasy-site`. Leave Framework as **Other**.
3. Under **Environment Variables**, add `ODDSBLAZE_API_KEY` with your OddsBlaze key.
4. Click **Deploy**.
5. In the project, open **Settings → Git**, set **Production Branch** to `fantasy-test-site`, then go to **Deployments** and redeploy the latest `fantasy-test-site` build.

Results are cached for 10 minutes, so the odds feed is called at most about 6 times an hour per book.
