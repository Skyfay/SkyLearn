// Prints a new VAPID key pair for Web Push: the public key (base64url) for VAPID_PUBLIC_KEY in
// wrangler.jsonc and the private key (base64url) for the secret VAPID_PRIVATE_KEY. Changing the
// pair later drops every existing push subscription, so make it once per Worker.
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url")
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey)
console.log(`VAPID_PUBLIC_KEY=${publicKey}`)
console.log(`VAPID_PRIVATE_KEY=${d}`)
