// Test-only preload: answers for Google and GitHub. A code or access token is base64url JSON of the identity.
const real = globalThis.fetch;
const identity = (value) => JSON.parse(Buffer.from(value, 'base64url').toString());
const reply = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  const bearer = () => identity(init.headers.Authorization.slice(7));
  if (url.href === 'https://github.com/login/oauth/access_token') return reply({ access_token: JSON.parse(init.body).code });
  if (url.href === 'https://api.github.com/user') return reply({ id: bearer().id, login: bearer().login });
  if (url.href === 'https://api.github.com/user/emails') return reply([{ email: bearer().email, primary: true, verified: true }]);
  // A token may name the app it was issued to; otherwise it is this one
  if (url.pathname === '/tokeninfo') return reply({ aud: identity(url.searchParams.get('access_token')).aud ?? process.env.GOOGLE_CLIENT_ID });
  if (url.pathname === '/oauth2/v3/userinfo') return reply({ sub: bearer().id, email: bearer().email, email_verified: true });
  return real(input, init);
};
