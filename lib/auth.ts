import type { NextAuthOptions } from "next-auth";
import { metaRequestContext } from "@/lib/meta/capi";
import Credentials from "next-auth/providers/credentials";
import { MongoDBAdapter } from "@auth/mongodb-adapter";
import clientPromise, { getDb } from "@/lib/mongodb";
import bcrypt from "bcryptjs";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { ObjectId } from "mongodb";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import { getDeviceId } from "@/lib/deviceId";

// When the app is served from a subdomain (dashboard.refocus.co.in) but the
// marketing site lives on the apex/www, set AUTH_COOKIE_DOMAIN=".refocus.co.in"
// so the session cookie is readable across subdomains. Left unset in local dev
// so cookies stay host-only on localhost.
const AUTH_COOKIE_DOMAIN = process.env.AUTH_COOKIE_DOMAIN;
const useSecureCookies = (process.env.NEXTAUTH_URL ?? "").startsWith("https://");
const cookiePrefix = useSecureCookies ? "__Secure-" : "";

const sharedCookies: NextAuthOptions["cookies"] = AUTH_COOKIE_DOMAIN
  ? {
      sessionToken: {
        name: `${cookiePrefix}next-auth.session-token`,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: useSecureCookies,
          domain: AUTH_COOKIE_DOMAIN,
        },
      },
      callbackUrl: {
        name: `${cookiePrefix}next-auth.callback-url`,
        options: {
          sameSite: "lax",
          path: "/",
          secure: useSecureCookies,
          domain: AUTH_COOKIE_DOMAIN,
        },
      },
      // CSRF token stays host-only: the __Host- prefix forbids a Domain
      // attribute, and auth flows only run on the dashboard host anyway.
      csrfToken: {
        name: `${useSecureCookies ? "__Host-" : ""}next-auth.csrf-token`,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: useSecureCookies,
        },
      },
    }
  : undefined;

export const authOptions: NextAuthOptions = {
  adapter: MongoDBAdapter(clientPromise),
  session: { strategy: "jwt" },
  ...(sharedCookies ? { cookies: sharedCookies } : {}),
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
        firebaseIdToken: { label: "Firebase ID Token", type: "text" },
        displayName: { label: "Display Name", type: "text" },
        browserFingerprint: { label: "Browser Fingerprint", type: "text" },
      },
      async authorize(credentials, req) {
        const deviceId = getDeviceId(req);
        const fingerprint = credentials?.browserFingerprint?.trim() || null;
        const firebaseIdToken = credentials?.firebaseIdToken?.trim();
        if (firebaseIdToken) {
          const ip = getClientIp(req);
          const ipLimit = await checkRateLimit(ip, "auth");
          if (!ipLimit.success) {
            throw new Error(
              "Too many authentication attempts. Please try again later.",
            );
          }

          try {
            const { verifyFirebaseIdToken } = await import(
              "@/lib/firebase/admin"
            );
            const decoded = await verifyFirebaseIdToken(firebaseIdToken);
            const { upsertFirebaseUser } = await import(
              "@/lib/users/upsertFirebaseUser"
            );
            const displayName = credentials?.displayName?.trim() || null;
            const user = await upsertFirebaseUser(
              decoded,
              displayName,
              ip,
              deviceId,
              fingerprint,
              metaRequestContext(req),
            );
            if (user.id) {
              const { recordLoginIp } = await import("@/lib/userIps");
              void recordLoginIp({
                userId: user.id,
                ip,
                method: "google",
                email: user.email,
              });
              const { recordDeviceSeen } = await import("@/lib/userDevices");
              void recordDeviceSeen({
                userId: user.id,
                deviceId,
                fingerprint,
                ip,
                source: "login",
              });
            }
            return {
              id: user.id,
              email: user.email,
              name: user.name,
              image: user.image,
            };
          } catch (err) {
            console.error("[auth] Firebase sign-in failed:", err);
            throw new Error(
              err instanceof Error && err.message
                ? err.message
                : "Firebase sign-in failed. Please try again.",
            );
          }
        }

        if (!credentials?.email || !credentials?.password) return null;

        // Rate limit by IP AND Email to prevent credential stuffing or locking out accounts via proxy
        const ip = getClientIp(req);
        const email = credentials.email.toLowerCase();
        
        const [ipLimit, emailLimit] = await Promise.all([
          checkRateLimit(ip, "auth"),
          checkRateLimit(email, "auth")
        ]);

        if (!ipLimit.success || !emailLimit.success) {
          throw new Error("Too many authentication attempts. Please try again later.");
        }

        let user: {
          _id: unknown;
          email: string;
          name?: string;
          hashedPassword?: string;
          avatar_url?: string | null;
          image?: string | null;
        } | null;
        try {
          const db = await getDb();
          user = await db
            .collection<{
              _id: unknown;
              email: string;
              name?: string;
              hashedPassword?: string;
              avatar_url?: string | null;
              image?: string | null;
            }>("users")
            .findOne({
              email: credentials.email.toLowerCase(),
            });
        } catch (err) {
          console.error("[auth] credentials sign-in: database unavailable:", err);
          throw new Error("Sign-in is temporarily unavailable. Please try again.");
        }
        if (!user || !user.hashedPassword) return null;
        const ok = await bcrypt.compare(
          credentials.password,
          user.hashedPassword
        );
        if (!ok) return null;
        const image = user.avatar_url ?? user.image ?? undefined;
        const userId = String(user._id);
        const { recordLoginIp } = await import("@/lib/userIps");
        void recordLoginIp({
          userId,
          ip,
          method: "credentials",
          email: user.email,
        });
        const { recordDeviceSeen } = await import("@/lib/userDevices");
        void recordDeviceSeen({
          userId,
          deviceId,
          fingerprint,
          ip,
          source: "login",
        });
        return {
          id: userId,
          email: user.email,
          name: user.name || undefined,
          image: image || undefined,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user?.image) {
        token.picture = user.image;
      }
      if (trigger === "update" && session) {
        const nextImage = (session as { image?: string | null }).image;
        if (nextImage !== undefined) {
          token.picture = nextImage || undefined;
        }
        const nextName = (session as { name?: string | null }).name;
        if (nextName !== undefined) {
          token.name = nextName || undefined;
        }
      }
      // JWT may predate profile photo upload; backfill once per token.
      if (
        token.sub &&
        !token.picture &&
        token.avatarLookupDone !== true &&
        ObjectId.isValid(token.sub)
      ) {
        token.avatarLookupDone = true;
        try {
          const db = await getDb();
          const doc = (await db.collection("users").findOne(
            { _id: new ObjectId(token.sub) },
            { projection: { avatar_url: 1, image: 1 } },
          )) as { avatar_url?: string | null; image?: string | null } | null;
          const url = resolveAvatarUrl(doc);
          if (url) token.picture = url;
        } catch {
          // ignore lookup failures
        }
      }
      // Admin role almost never changes; resolve it once per token instead
      // of on every /api/admin/me request for the life of the session.
      // ("admin" mirrors ADMIN_ROLE in lib/admin.ts — kept as a literal here
      // to avoid a circular import, since lib/admin.ts imports authOptions.)
      if (token.sub && token.adminLookupDone !== true && ObjectId.isValid(token.sub)) {
        token.adminLookupDone = true;
        try {
          const db = await getDb();
          const doc = (await db
            .collection("users")
            .findOne(
              { _id: new ObjectId(token.sub) },
              { projection: { role: 1 } },
            )) as { role?: string | null } | null;
          token.isAdmin = doc?.role === "admin";
        } catch {
          // ignore lookup failures; leave unresolved so it's retried next request
          token.adminLookupDone = false;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token?.sub) {
        if (session.user) {
          (session.user as { id?: string }).id = token.sub;
        }
      }
      if (token.picture && session.user) {
        session.user.image = token.picture as string;
      }
      if (session.user && token.adminLookupDone === true) {
        (session.user as { isAdmin?: boolean }).isAdmin = token.isAdmin === true;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
};


