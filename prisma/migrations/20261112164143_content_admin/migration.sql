-- CreateEnum
CREATE TYPE "BlogPostStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "site_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "blog_posts" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "coverUrl" TEXT,
    "body" TEXT NOT NULL,
    "status" "BlogPostStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "blog_posts_slug_key" ON "blog_posts"("slug");

-- CreateIndex
CREATE INDEX "blog_posts_status_publishedAt_idx" ON "blog_posts"("status", "publishedAt");

-- Existing articles (previously hard-coded in apps/web/src/lib/blog.ts)
INSERT INTO "blog_posts" ("id", "slug", "title", "excerpt", "category", "coverUrl", "body", "status", "publishedAt", "createdAt", "updatedAt") VALUES
(gen_random_uuid(), $pk$design-a-church-poster-people-read$pk$, $pk$How to design a church poster people actually read$pk$, $pk$Most posters are glanced at for two seconds. Here's how to make those seconds count for your next service or crusade.$pk$, $pk$Posters$pk$, NULL, $pk$A poster on a church noticeboard or a matatu stage competes with dozens of others. People decide in a couple of seconds whether to stop and read, so the design has one job: say what, when and where, fast.

> If people can read the event name and the date from across the room, your poster is doing its job.

## Lead with one big message

Pick the single most important line, usually the event name such as "Sunday Praise Service" or "Youth Crusade 2027", and make it the largest text on the page. Everything else should be clearly smaller.

## Put the date, time and venue together

Readers look for these three details in one place. Group them in a single block near the bottom, for example: Sun 9:00 AM · Main Sanctuary.

## Keep the words short

- Use a short tagline instead of a paragraph.

- Cut anything a reader doesn't need to decide to attend.

- Add a QR code for the location pin or the livestream link instead of long URLs.

## Check it from a distance

Before printing, step back about three metres from your screen, or shrink the preview. If you can still read the event name and the date, the poster will work on the wall.

Our poster templates already follow these rules, so you only fill in your details. Choose one, customize it in minutes, then download an A3 PDF or have it printed in Nairobi.$pk$, 'PUBLISHED', $pk$2026-11-10T09:00:00+03:00$pk$::timestamptz, now(), now()),
(gen_random_uuid(), $pk$business-cards-that-get-kept$pk$, $pk$Business cards that get kept: 5 simple rules$pk$, $pk$A business card is often the only thing a client takes home. These five rules help yours end up in a wallet, not a bin.$pk$, $pk$Business Cards$pk$, NULL, $pk$Business cards still matter in Kenya, from chama meetings and church events to trade fairs. A good card makes it easy for someone to remember you and call you back.

> A good card answers two questions in a glance: who are you, and how do I reach you?

## 1. Your name and what you do come first

Your name and your role or service should be the first things someone reads. "Property Consultant" or "Braids & Locs Specialist" tells people exactly why they should keep the card.

## 2. One phone number, clearly written

List the number you actually answer, and write it as people dial it, for example 0712 345 678. Add your WhatsApp if it's different.

## 3. Leave breathing space

A crowded card is hard to read. Leave space around the edges and between lines; 85 × 55 mm is small, so every detail needs room.

## 4. Add a QR code

A QR code can open your WhatsApp chat, website or location pin. It saves typing and keeps the card clean.

## 5. Print on good card

Thin paper feels cheap and bends in a wallet. A thicker card stock (300 gsm or more) feels professional and lasts longer.

Start from one of our business card templates, add your details and order printing with delivery across Kenya.$pk$, 'PUBLISHED', $pk$2026-11-05T09:00:00+03:00$pk$::timestamptz, now(), now()),
(gen_random_uuid(), $pk$wedding-and-ruracio-invitation-wording$pk$, $pk$How to word your wedding or ruracio invitation$pk$, $pk$Who to name first, what details to include and how to handle RSVPs, with simple wording you can copy.$pk$, $pk$Invitations$pk$, NULL, $pk$The invitation is the first thing your guests see of your big day. Clear, warm wording makes it easy for them to plan, and saves you dozens of phone calls asking "what time is it again?"

> Clear wording saves you dozens of phone calls and helps every guest arrive on time.

## Start with who is inviting

Traditionally the families host, so many invitations open with the parents' names: "Mr. & Mrs. Kamau together with Mr. & Mrs. Otieno request the pleasure of your company…". If you're hosting yourselves, simply start with your two names.

## Include the essentials

- The couple's names, written clearly.

- Day, date and time, for example Saturday, 12 December 2026 at 10:00 AM.

- Venue name and area, plus a QR code with the location pin.

- Dress code or colour theme, if you have one.

## Ruracio and traditional ceremonies

For a ruracio or other traditional ceremony, say which families are meeting and add a short line about the occasion, such as "to celebrate the dowry ceremony of…". Keep the tone respectful and warm.

## Make RSVPs easy

Give one contact name and phone number, and an RSVP date about two weeks before the event. A WhatsApp number works best for most guests.

## Check before you print

Ask a second person to check names, dates and spellings. A typo on 200 printed cards is an expensive mistake.

Our invitation templates have all of these fields ready. Fill them in, preview live, and download or order printed cards with delivery across Kenya.$pk$, 'PUBLISHED', $pk$2026-11-01T09:00:00+03:00$pk$::timestamptz, now(), now()),
(gen_random_uuid(), $pk$print-ready-files-explained$pk$, $pk$Print-ready files explained: bleed, crop marks and DPI$pk$, $pk$Printers ask for "print-ready PDFs with bleed". Here's what that means, in plain language, and why it matters.$pk$, $pk$Printing Tips$pk$, NULL, $pk$If you've ever taken a design to a print shop, you may have heard words like bleed, crop marks and DPI. They sound technical, but they're simple, and getting them right avoids white edges and blurry prints.

> Get bleed, crop marks and resolution right, and your print will look exactly like your screen.

## Bleed

Printers print on a slightly larger sheet and then trim it to size. Trimming is never perfectly exact, so backgrounds and images should extend about 3 mm past the edge. That extra area is called bleed. Without it, you can get thin white lines along the edges.

## Crop marks

Crop marks are small lines in the corners that show the printer exactly where to cut. They sit outside the design, so they never appear on the finished print.

## DPI (resolution)

DPI means dots per inch. For printing, photos should be about 300 DPI at their printed size. A photo that looks fine on your phone can look blurry on an A3 poster if it's too small.

- 300 DPI: sharp print quality.

- 150 DPI: fine for WhatsApp and email sharing.

- Below 150 DPI: likely to look soft or pixelated when printed.

## The easy way

When you download a PryntKit design, choose "PDF with bleed & crop marks" for a print shop, or plain "PDF – print ready" for home and office printers. The editor also warns you if a photo is too small for sharp printing.$pk$, 'PUBLISHED', $pk$2026-10-28T09:00:00+03:00$pk$::timestamptz, now(), now())
ON CONFLICT ("slug") DO NOTHING;
