# Sign-in, tracking and admin: setup guide

Everything to configure so sign-up, sign-in, Google, emails and the admin panel
work in production. Do the steps in order. Expect about an hour, most of it
waiting for DNS and Google.

> **Use one Supabase project per environment** (e.g. `placioo-dev` and `placioo-prod`).
> Email links are built from the project's Site URL, so a shared project would
> send people to the wrong app.

---

## 1. Supabase project and database

1. Create a project at supabase.com (the project in the current `.env.local`
   no longer exists: its address doesn't resolve).
2. **SQL Editor** → run every file in `supabase/migrations/` **in order**,
   `…000001` through `…000006`. (Or `supabase db push` with the CLI.)
3. Make yourself the first admin. Sign up in the app first, then run:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@yourdomain.com';
   ```
   After that, give other admins access from **Admin → Users → Make admin**.
   You can't remove your own admin access or suspend yourself; another admin has to.
4. **Project Settings → API**: copy the Project URL and the `anon` public key into
   `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## 2. Authentication → URL Configuration

| Setting | Value |
|---|---|
| Site URL | `https://yourdomain.com` (dev project: `http://localhost:3000`) |
| Redirect URLs | `https://yourdomain.com/**`, `http://localhost:3000/**`, and for Vercel previews `https://*-<your-team>.vercel.app/**` |

Google sign-in and password resets are refused if the app's address isn't in this list.

## 3. Authentication → Emails → SMTP Settings (required for real users)

Supabase's built-in email only sends to your own team's addresses, a few per
hour. Real users won't get confirmation emails until this is set.

1. Pick a provider: **Resend**, Postmark or Amazon SES.
2. Verify a sending domain there (e.g. `mail.yourdomain.com`) and add the
   SPF/DKIM DNS records it gives you, or emails land in spam.
3. In Supabase, turn on **Custom SMTP** and fill in host, port, user,
   password, sender email (`no-reply@yourdomain.com`) and sender name.
4. **Authentication → Rate Limits**: raise "emails sent per hour" to suit your traffic
   (e.g. 100), now that you have your own SMTP.

## 4. Authentication → Emails → Templates

Replace the link in each template so it points at the app's `/auth/confirm`
route. This makes links work **on any device**: the old `{{ .ConfirmationURL }}`
links only work in the browser that asked for the email.

**Confirm signup**
```html
<h2>Confirm your email</h2>
<p>Thanks for signing up for Placioo. Confirm your email to activate your account:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/overview">Confirm my email</a></p>
<p>If you didn't sign up, you can ignore this email.</p>
```

**Reset password**
```html
<h2>Reset your password</h2>
<p>Someone asked to reset the password for {{ .Email }}. If that was you:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/update-password">Choose a new password</a></p>
<p>The link expires in one hour. If you didn't ask, ignore this email: your password stays the same.</p>
```

**Change email address** (used when email change is added to Settings)
```html
<h2>Confirm your new email</h2>
<p>Confirm that you want to use {{ .NewEmail }} for your Placioo account:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/settings">Confirm new email</a></p>
```

## 5. Authentication → Sign In / Providers

**Email**
- Enable Email provider: on
- Confirm email: **on**
- Secure email change: **on**
- Minimum password length: **8**; password requirements: **letters and digits**
  (matches the sign-up form)
- Leaked password protection: **on** (needs the Pro plan; worth it)

**Google**
1. Google Cloud Console → create a project → **APIs & Services → OAuth consent screen**:
   External, app name, support email, your domain under authorised domains,
   and links to your `/privacy` and `/terms` pages. Scopes: `email`, `profile`, `openid`.
   Publish the app (while it's in testing, only listed test users can sign in).
2. **Credentials → Create credentials → OAuth client ID** → Web application.
   - Authorised JavaScript origins: `https://yourdomain.com` (and `http://localhost:3000` for dev)
   - Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
     (shown on Supabase's Google provider page)
3. Paste the Client ID and Client Secret into Supabase → Google provider → enable.
4. Set `NEXT_PUBLIC_AUTH_GOOGLE=true` in the app's environment. The button stays
   hidden until you do, so it never shows half-configured.

Google sign-ups get a profile with their name, photo and `signup_provider = google`.

## 6. Authentication → Attack Protection

- **CAPTCHA protection**: on, provider **Turnstile**.
  1. Cloudflare dashboard → Turnstile → Add site (your domain, plus `localhost` for dev),
     widget mode "Managed".
  2. Paste the **secret key** into Supabase.
  3. Put the **site key** in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

  Set both or neither. If Supabase requires CAPTCHA but the app has no site
  key, every sign-in fails with "The security check failed".

## 7. Sessions (Authentication → Sessions)

The defaults are fine to start with: JWT expiry 3600 s and refresh-token rotation on.
On the Pro plan you can add an inactivity timeout (e.g. 30 days).

## 8. Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Production value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | from step 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from step 1 |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` |
| `NEXT_PUBLIC_DATA_BACKEND` | `supabase` (so production can never fall back to browser-only mode) |
| `NEXT_PUBLIC_AUTH_GOOGLE` | `true` once step 5 is done |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | from step 6 |

Never put the `service_role` key in a `NEXT_PUBLIC_` variable. Nothing in this
release needs it.

## 9. Check it works (about 10 minutes)

1. Sign up with email on a laptop → open the confirmation email **on your phone** → you land signed in.
2. Sign out → sign in. Try a wrong password (generic error). Sign in before confirming a
   second account: the "Resend confirmation email" button appears.
3. Forgot password → the email link opens the "new password" page.
4. Continue with Google, from both the sign-in and the sign-up page.
5. As admin: **Admin → Users** lists both accounts with their counts; the new sign-ins
   appear under **Activity**.
6. Suspend the test account → in its browser, switch tabs and come back: it sees the
   suspended screen, and its store URL stops loading. Reactivate it.
7. Take down a published site → the owner's Publish panel says why; republishing
   doesn't bring it back; **Restore** does. Both actions appear in **Admin log**.

---

## What gets tracked

| Where | What |
|---|---|
| `profiles` | email, name, company, role, status (+ reason), sign-up provider, terms accepted at, last sign-in |
| `audit_events` (written by database triggers) | sign-up, email confirmed, sign-in, email changed; project created/renamed/deleted; product created/deleted/status changed; 3D model uploaded/replaced; AR generated/removed; website published (with product count and version)/unpublished/taken down/restored; account suspended/reactivated/role changed |
| `admin_actions` | every admin action: who, when, on which account, reason. Kept even after accounts are deleted |

Per-account numbers in the admin panel (projects, products, AR-ready, live
websites, published products, storage) are calculated live from the data.

## What admins can and can't do

| Can | Can't |
|---|---|
| See every account, its numbers, projects, websites and activity | Open users' private files or edit their projects |
| Search, filter, sort and export accounts as CSV | Change their own role or status |
| Suspend / reactivate accounts (reason required, shown to the user) | Suspend another admin without first removing admin access |
| Give / remove admin access | Act without leaving a record in the admin log |
| Take down / restore published websites (reason required) | |

**Known limits:** a takedown hides the store page, but the files already copied
to public storage stay at their (random, unlisted) addresses until the owner
unpublishes or deletes the project. Deleting a user account outright is done
from Supabase → Authentication → Users for now.
