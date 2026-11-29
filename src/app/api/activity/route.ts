import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  clearSearchHistory,
  dismissNotification,
  listInAppNotifications,
  listRecentlyViewed,
  listSearchHistory,
  recordRecentlyViewed,
  recordSearchHistory,
  submitUserFeedback,
} from "@/lib/repository";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({
      authenticated: false,
      recentlyViewed: [],
      searchHistory: [],
      notifications: [],
    });
  }

  return NextResponse.json({
    authenticated: true,
    recentlyViewed: listRecentlyViewed(user.id, 6),
    searchHistory: listSearchHistory(user.id, 8),
    notifications: listInAppNotifications(user.id),
  });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    const body = (await request.json()) as {
      action?: string;
      opportunityId?: string;
      query?: string;
      category?: string;
      notifKey?: string;
      rating?: number;
      feedbackCategory?: string;
      message?: string;
      pagePath?: string;
    };

    if (body.action === "feedback") {
      const msg = (body.message || "").trim();
      if (msg.length < 5) {
        return NextResponse.json(
          { error: "Please share at least 5 characters of feedback." },
          { status: 400 }
        );
      }
      const created = submitUserFeedback({
        userId: user?.id ?? null,
        rating: Number(body.rating ?? 5),
        category: body.feedbackCategory || "general",
        message: msg,
        pagePath: body.pagePath || "",
      });
      return NextResponse.json({ ok: true, feedback: created });
    }

    if (!user) {
      return NextResponse.json({ ok: false, authenticated: false });
    }

    if (body.action === "record_view" && body.opportunityId) {
      recordRecentlyViewed(user.id, body.opportunityId);
    } else if (body.action === "record_search" && body.query) {
      recordSearchHistory(user.id, body.query, body.category || null);
    } else if (body.action === "dismiss_notification" && body.notifKey) {
      dismissNotification(user.id, body.notifKey);
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to process activity update." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  if (searchParams.get("type") === "search_history") {
    clearSearchHistory(user.id);
  }
  return NextResponse.json({ ok: true });
}
