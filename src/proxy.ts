import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isAdminUser, isSignupAllowed } from "@/lib/auth";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({
    request: req,
  });

  try {
    const pathname = req.nextUrl.pathname;

    // Block public signup route unless explicitly enabled via NEXT_PUBLIC_ALLOW_SIGNUP=true
    if (pathname.startsWith("/signup") && !isSignupAllowed()) {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return req.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              req.cookies.set(name, value)
            );
            res = NextResponse.next({
              request: req,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              res.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    if (pathname.startsWith("/evaluator")) {
      const pathSegments = pathname.split("/").filter(Boolean);
      const evaluatorId = pathSegments[1];

      if (!evaluatorId || !UUID_REGEX.test(evaluatorId)) {
        return NextResponse.redirect(new URL("/", req.url));
      }

      const { data: evaluator, error } = await supabase
        .from("period_evaluators")
        .select(
          "id, evaluator_status, evaluation_period:evaluation_period_id(id, status)"
        )
        .eq("id", evaluatorId)
        .maybeSingle();

      if (error || !evaluator) {
        return NextResponse.redirect(new URL("/", req.url));
      }

      if (evaluator.evaluator_status === "completed") {
        return NextResponse.redirect(new URL("/", req.url));
      }

      const rawPeriod = evaluator.evaluation_period as
        | { id: string; status: string }
        | { id: string; status: string }[]
        | null;
      const period = Array.isArray(rawPeriod) ? rawPeriod[0] : rawPeriod;

      // Only allow evaluator access while the parent evaluation period is active
      if (!period || period.status !== "active") {
        return NextResponse.redirect(new URL("/", req.url));
      }

      return res;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const protectedPrefixes = [
      "/dashboard",
      "/dormers",
      "/evaluation",
      "/results",
    ];

    const isProtected = protectedPrefixes.some((p) => pathname.startsWith(p));

    if (isProtected) {
      if (!user) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("redirectedFrom", pathname);
        return NextResponse.redirect(loginUrl);
      }

      if (!isAdminUser(user)) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("error", "unauthorized");
        return NextResponse.redirect(loginUrl);
      }
    }

    return res;
  } catch (err) {
    console.error("[proxy] unexpected error", err);
    return NextResponse.redirect(new URL("/login", req.url));
  }
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/dormers/:path*",
    "/evaluation/:path*",
    "/results/:path*",
    "/evaluator/:path*",
    "/signup/:path*",
  ],
};
