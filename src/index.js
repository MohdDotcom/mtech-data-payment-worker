import { Auth, WorkersKVStoreSingle } from "firebase-auth-cloudflare-workers";

export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "https://mohddotcom.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname === "/") {
      return new Response("Mtech Data Payment API is running", {
        headers: corsHeaders,
      });
    }

    if (url.pathname === "/verify") {
      const token = request.headers
        .get("Authorization")
        ?.replace("Bearer ", "");

      if (!token) {
        return new Response(
          JSON.stringify({ error: "Missing Firebase token" }),
          {
            status: 401,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      }

      try {
        const keyStore = WorkersKVStoreSingle.getOrInitialize(
          env.PUBLIC_JWK_CACHE_KEY,
          env.PUBLIC_JWK_CACHE_KV
        );

        const auth = Auth.getOrInitialize(env.PROJECT_ID, keyStore);

        const claims = await auth.verifyIdToken(token);

        return new Response(
          JSON.stringify({
            verified: true,
            uid: claims.uid,
            email: claims.email || null,
          }),
          {
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      } catch (error) {
        return new Response(
          JSON.stringify({ error: "Invalid Firebase token" }),
          {
            status: 401,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      }
    }

    if (url.pathname === "/initialize" && request.method === "POST") {
      const token = request.headers
        .get("Authorization")
        ?.replace("Bearer ", "");

      if (!token) {
        return new Response(
          JSON.stringify({ error: "Missing Firebase token" }),
          {
            status: 401,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      }

      try {
        const keyStore = WorkersKVStoreSingle.getOrInitialize(
          env.PUBLIC_JWK_CACHE_KEY,
          env.PUBLIC_JWK_CACHE_KV
        );

        const auth = Auth.getOrInitialize(env.PROJECT_ID, keyStore);
        const claims = await auth.verifyIdToken(token);

        const body = await request.json();
        const amount = Number(body.amount);

        if (
          !Number.isInteger(amount) ||
          amount < 100 ||
          amount > 100000
        ) {
          return new Response(
            JSON.stringify({ error: "Invalid amount" }),
            {
              status: 400,
              headers: {
                ...corsHeaders,
                "Content-Type": "application/json",
              },
            }
          );
        }

        if (!claims.email) {
          return new Response(
            JSON.stringify({ error: "Account email required" }),
            {
              status: 400,
              headers: {
                ...corsHeaders,
                "Content-Type": "application/json",
              },
            }
          );
        }

        const reference = "MTECH_" + crypto.randomUUID();

        const paymentResponse = await fetch(
          "https://api.paystack.co/transaction/initialize",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: claims.email,
              amount: amount * 100,
              reference: reference,
              currency: "NGN",
            }),
          }
        );

        const paymentData = await paymentResponse.json();

        if (!paymentResponse.ok || !paymentData.status) {
          return new Response(
            JSON.stringify({ error: "Payment initialization failed" }),
            {
              status: 502,
              headers: {
                ...corsHeaders,
                "Content-Type": "application/json",
              },
            }
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            authorization_url: paymentData.data.authorization_url,
            reference: paymentData.data.reference,
          }),
          {
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      } catch (error) {
        return new Response(
          JSON.stringify({ error: "Unable to initialize payment" }),
          {
            status: 401,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
            },
          }
        );
      }
    }

    return new Response("Not found", {
      status: 404,
      headers: corsHeaders,
    });
  },
};
