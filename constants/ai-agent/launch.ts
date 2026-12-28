// shwerni ai agent: the launch switch. false: the page and every agent route (chat, confirm,
// change, consent, chats, go) need the preview cookie, as in the preview. true: they are open to
// everyone, without the cookie. either way the page stays noindex, out of the sitemap and out of
// tracking (NO_TRACKING_PATH). flipping it is Ziad's call, in its own commit
export const AI_AGENT_PUBLIC = false;
