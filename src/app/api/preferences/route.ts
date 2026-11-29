import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getUserPreferences,
  upsertUserPreferences,
} from "@/lib/repository";
import {
  DEFAULT_THEME,
  THEME_COOKIE_NAME,
  ThemeId,
  parseThemeId,
} from "@/lib/theme";
import { cookies } from "next/headers";

export async function GET() {
  const user = await getSessionUser();
  const cookieStore = await cookies();
  const cookieTheme = parseThemeId(cookieStore.get(THEME_COOKIE_NAME)?.value);

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      preferences: {
        userId: "",
        theme: cookieTheme,
        language: "en",
        deadlineReminderDays: 7,
        emailNotificationsEnabled: true,
        inAppRemindersEnabled: true,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  const preferences = getUserPreferences(user.id);
  return NextResponse.json({
    authenticated: true,
    preferences,
  });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as {
      theme?: string;
      language?: string;
      deadlineReminderDays?: number;
      emailNotificationsEnabled?: boolean;
      inAppRemindersEnabled?: boolean;
    };

    const user = await getSessionUser();
    const theme: ThemeId =
      body.theme === "dark" || body.theme === "light" || body.theme === "cream"
        ? body.theme
        : DEFAULT_THEME;

    let savedPreferences = null;
    if (user) {
      savedPreferences = upsertUserPreferences(user.id, {
        ...(body.theme !== undefined ? { theme } : {}),
        ...(body.language !== undefined
          ? { language: body.language === "hi" ? "hi" : "en" }
          : {}),
        ...(body.deadlineReminderDays !== undefined
          ? { deadlineReminderDays: Number(body.deadlineReminderDays) || 7 }
          : {}),
        ...(body.emailNotificationsEnabled !== undefined
          ? { emailNotificationsEnabled: Boolean(body.emailNotificationsEnabled) }
          : {}),
        ...(body.inAppRemindersEnabled !== undefined
          ? { inAppRemindersEnabled: Boolean(body.inAppRemindersEnabled) }
          : {}),
      });
    }

    const res = NextResponse.json({
      ok: true,
      authenticated: Boolean(user),
      preferences: savedPreferences ?? {
        userId: "",
        theme,
        language: body.language === "hi" ? "hi" : "en",
        deadlineReminderDays: Number(body.deadlineReminderDays) || 7,
        emailNotificationsEnabled:
          body.emailNotificationsEnabled !== undefined
            ? Boolean(body.emailNotificationsEnabled)
            : true,
        inAppRemindersEnabled:
          body.inAppRemindersEnabled !== undefined
            ? Boolean(body.inAppRemindersEnabled)
            : true,
        updatedAt: new Date().toISOString(),
      },
    });

    if (body.theme !== undefined) {
      res.cookies.set(THEME_COOKIE_NAME, theme, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }

    return res;
  } catch {
    return NextResponse.json(
      { error: "Unable to save preferences." },
      { status: 500 }
    );
  }
}
