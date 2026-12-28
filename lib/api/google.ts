import "server-only";
import { meet } from "@googleapis/meet";
import { JWT } from "google-auth-library";
import { cacheLife } from "next/cache";

// get meetings
function getMeetClient() {
  if (!process.env.MEET_PRIVATE_KEY || !process.env.MEET_CLIENT_EMAIL) {
    throw new Error("Google Meet API environment variables are missing!");
  }

  // the JWT client (google-auth-library, the one googleapis used) handles Domain-Wide Delegation ("subject")
  const authClient = new JWT({
    email: process.env.MEET_CLIENT_EMAIL,
    key: process.env.MEET_PRIVATE_KEY.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/meetings.space.created"],
    subject: process.env.MEET_SERVICE_EMAIL,
  });

  // the meet v2 REST client alone (@googleapis/meet), the same client googleapis' google.meet built
  return meet({
    version: "v2",
    auth: authClient,
  });
}

export async function createGoogleMeeting() {
  const client = getMeetClient();

  const response = await client.spaces.create({
    requestBody: {
      config: {
        accessType: "OPEN",
      },
    },
  });
  
  return response.data.meetingUri;
}

// youtube props
type Video = {
  id: string;
  title: string;
  thumbnail: string;
  date: string;
};

export async function getYouTubeVideos(count: number = 5): Promise<Video[]> {
  try {
    return await fetchYouTubeVideos(count);
  } catch {
    // errors aren't cached, so the next request tries again
    return [];
  }
}

// cached for hours (revalidates hourly, like the old fetch revalidate: 3600), so the home
// page doesn't wait on a live youtube api call. throws on failure so an empty list is never cached
async function fetchYouTubeVideos(count: number): Promise<Video[]> {
  "use cache";
  cacheLife("hours");

  // security
  const API_KEY = process.env.YOUTUBE_API_KEY;
  const CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID;

  // get 5 videos from the channel
  const url = `https://www.googleapis.com/youtube/v3/search?key=${API_KEY}&channelId=${CHANNEL_ID}&part=snippet,id&order=date&maxResults=${count}&type=video&videoDuration=short`;
  const res = await fetch(url, {
    // revalidate every 1 hour (3600 seconds) so you don't waste API quota
    next: { revalidate: 3600 },
  });

  if (!res.ok) throw new Error(`youtube api ${res.status}`);

  const data = await res.json();

  // transform data
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return data.items.map((item: any) => ({
    id: item.id.videoId,
    title: item.snippet.title
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&"),
    thumbnail: item.snippet.thumbnails.medium.url,
    date: new Date(item.snippet.publishedAt).toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
  }));
}
