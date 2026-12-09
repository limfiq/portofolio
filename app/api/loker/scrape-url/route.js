import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { fetchPublicUrl, parsePublicUrl, UnsafeUrlError } from "@/utils/safeUrlFetch";

export async function POST(req) {
    try {
        const supabase = await createSupabaseServerClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        let payload;
        try {
            payload = await req.json();
        } catch {
            return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
        }

        const { url } = payload || {};
        if (typeof url !== "string" || !url.trim()) {
            return NextResponse.json({ error: "URL is required" }, { status: 400 });
        }

        let title = "";
        let description = "";
        let sourceName = "Manual / Sosial Media";
        let company = "";

        try {
            // Determine source name from hostname
            const urlObj = parsePublicUrl(url);
            const hostname = urlObj.hostname.replace(/^www\./, '').toLowerCase();
            if (hostname === 'projects.co.id' || hostname.endsWith('.projects.co.id')) sourceName = "projects.co.id";
            else if (hostname === 'upwork.com' || hostname.endsWith('.upwork.com')) sourceName = "Upwork";
            else if (hostname === 'freelancer.co.id' || hostname.endsWith('.freelancer.co.id') || hostname === 'freelancer.com' || hostname.endsWith('.freelancer.com')) sourceName = "Freelancer";
            else if (hostname === 'jobstreet.com' || hostname.endsWith('.jobstreet.com') || hostname === 'jobstreet.co.id' || hostname.endsWith('.jobstreet.co.id')) sourceName = "Jobstreet";
            else sourceName = hostname;

            const response = await fetchPublicUrl(url);

            if (response.status >= 200 && response.status < 300) {
                const contentType = (response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
                if (!["text/html", "application/xhtml+xml"].includes(contentType)) {
                    return NextResponse.json({ error: "URL tidak menyajikan halaman HTML." }, { status: 415 });
                }
                const html = response.body;
                const $ = cheerio.load(html);

                // Try to get Title (priority: og:title -> h1 -> title)
                title = $('meta[property="og:title"]').attr('content') || 
                        $('meta[name="twitter:title"]').attr('content') ||
                        $('h1').first().text() || 
                        $('title').text();

                // Try to get Description (priority: og:description -> meta description -> first meaningful paragraph)
                description = $('meta[property="og:description"]').attr('content') || 
                              $('meta[name="twitter:description"]').attr('content') ||
                              $('meta[name="description"]').attr('content');

                // Platform specific fallbacks if meta tags are insufficient
                if (sourceName === "projects.co.id" && !description) {
                    description = $('.project-description').text() || description;
                }

                // Clean up title (remove site names often appended)
                if (title) {
                    title = title.replace(/\s*[-|]\s*(projects\.co\.id|Upwork|Freelancer|Jobstreet).*$/i, '').trim();
                    title = title.replace(/\s*-\s*Cari Pekerjaan.*$/i, '').trim();
                }

                // If description is still empty, grab some paragraphs
                if (!description) {
                    let pText = "";
                    $('p').each((i, el) => {
                        if (i < 3) pText += $(el).text() + "\n\n";
                    });
                    description = pText.trim();
                }

            } else {
                return NextResponse.json({ error: "Halaman sumber tidak dapat diambil." }, { status: 502 });
            }
        } catch (fetchError) {
            console.error("Error fetching URL:", fetchError.message);
            if (fetchError instanceof UnsafeUrlError) {
                return NextResponse.json({ error: fetchError.message }, { status: 400 });
            }
            return NextResponse.json({ error: "Gagal mengambil halaman sumber." }, { status: 502 });
        }

        return NextResponse.json({
            title: title || "",
            description: description || "",
            company: company || "",
            source: sourceName,
            url: url
        }, { status: 200 });

    } catch (error) {
        console.error("Scrape URL error:", error);
        return NextResponse.json({ error: "Terjadi kesalahan saat memproses URL." }, { status: 500 });
    }
}
