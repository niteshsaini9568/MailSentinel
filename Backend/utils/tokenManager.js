const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User.model");
require("dotenv").config();

const createOAuthClient = () => new OAuth2Client({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: process.env.GOOGLE_REDIRECT_URI,
    transporterOptions: { timeout: 15000 }
});

/**
 * Checks if the user's access token is expired or close to expiration,
 * refreshes it if necessary using the refresh token, and returns a valid access token.
 * 
 * @param {string} email - The user's email address.
 * @returns {Promise<string>} - A valid access token.
 */
async function getValidAccessToken(email) {
    const user = await User.findOne({ email });
    if (!user) {
        throw new Error(`User not found: ${email}`);
    }

    const now = new Date();
    // Refresh the access token if it's expired or expires in the next 5 minutes (300,000 ms)
    if (!user.expiresAt || new Date(user.expiresAt).getTime() - now.getTime() < 300000) {
        if (!user.refreshToken) {
            throw new Error(`Refresh token missing for user: ${email}. Please login again.`);
        }

        console.log(`🔄 Refreshing access token for ${email}...`);
        try {
            const oAuthClient = createOAuthClient();
            oAuthClient.setCredentials({ refresh_token: user.refreshToken });
            const { credentials } = await oAuthClient.refreshAccessToken();

            user.accessToken = credentials.access_token;
            // Update expiresAt. If credentials.expiry_date is provided (in ms), use it; otherwise default to +1 hour.
            user.expiresAt = new Date(credentials.expiry_date || (Date.now() + 3600 * 1000));
            await user.save();
            console.log(`✅ Token refreshed successfully for ${email}`);
        } catch (refreshErr) {
            console.error(`❌ Failed to refresh token for ${email}:`, refreshErr.message);
            // Revoked/expired grant: stop polling this account until the user signs in again.
            if (refreshErr.response?.data?.error === 'invalid_grant' || /invalid_grant/.test(refreshErr.message)) {
                await User.updateOne({ email }, { $set: { isLoggedIn: false } });
            }
            throw new Error(`Token refresh failed: ${refreshErr.message}`);
        }
    }

    return user.accessToken;
}

module.exports = {
    getValidAccessToken,
    createOAuthClient
};
