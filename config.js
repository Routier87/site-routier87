// Configuration privée ROUTIER 87. Ne jamais publier ce fichier.
module.exports = {
  port: 3000,
  baseUrl: "http://localhost:3000",
  adminDiscordId: "946284221150949396",
  discord: {
    clientId: "1584648265389838490",
    clientSecret: "QIm20kWwWKsHH6JauD3nuDoBCBq6MwoK",
    redirectUri: "http://localhost:3000/auth/discord/callback",
    inviteUrl: "https://discord.gg/akPxj8hZ57",
    applicationWebhook: "https://discord.com/api/webhooks/1584647893556527235/zUD1DVSf6_6XuOxpbqgDc5Wzh__4-IGyhEJen7EkQaEs4YvAsVzgC_F10wCXffczMsGk"
  },
  email: {
    host: "", port: 587, secure: false,
    user: "", password: "",
    from: "ROUTIER 87 <noreply@example.com>"
  },
  maxUploadMb: 500
};
