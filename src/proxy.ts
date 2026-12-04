import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({
    request: req,
  });

  try {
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

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const pathname = req.nextUrl.pathname;

    if (pathname.startsWith("/evaluator")) {
      const pathSegments = pathname.split("/").filter(Boolean);
      const evaluatorId = pathSegments[1];

      if (!evaluatorId) {
        return NextResponse.redirect(new URL("/", req.url));
      }

      const { data: evaluator, error } = await supabase
        .from("period_evaluators")
        .select("id, evaluator_status")
        .eq("id", evaluatorId)
        .maybeSingle();

      if (error || !evaluator) {
        return NextResponse.redirect(new URL("/", req.url));
      }

      if (evaluator.evaluator_status === "completed") {
        return NextResponse.redirect(new URL("/", req.url));
      }

      return res;
    }

    const protectedPrefixes = [
      "/dashboard",
      "/dormers",
      "/evaluation",
      "/results",
    ];

    const isProtected = protectedPrefixes.some((p) => pathname.startsWith(p));

    if (!user && isProtected) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("redirectedFrom", pathname);
      return NextResponse.redirect(loginUrl);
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
  ],
};
