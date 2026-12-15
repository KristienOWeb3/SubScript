import Image from "next/image";

/*
 * "Circle Alliance Member" badge for the marketing site.
 *
 * Circle's Alliance Program terms (Section A(2), circle.com/cap-terms-and-conditions) allow members to
 * show the badge on their website only:
 *   - in the exact form Circle provides (no recolouring, cropping, redrawing or added text),
 *   - following any usage guidelines Circle provides,
 *   - to identify participation in the program, never to suggest Circle endorses or sponsors SubScript,
 *   - and it must come down promptly if Circle asks or membership ends.
 * Section A(1) also says not to name Circle or the program publicly without Circle's written approval,
 * other than through the badge, so this component shows nothing in production until the official file
 * is in place.
 *
 * To go live: download the official badge from the Circle Alliance Hub (members-only), save it under
 * /public/badges/, and fill in OFFICIAL_BADGE below with its path and real pixel size. Do not edit
 * the file itself.
 */
const OFFICIAL_BADGE: { src: string; width: number; height: number } | null = null;

/* Public listing in the Circle Alliance Directory. */
export const CIRCLE_ALLIANCE_PROFILE_URL = "https://partners.circle.com/partner/subscript";

/* Preview deployments and local dev only, so the placeholder can never reach production. */
const showPlaceholder =
    process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";

export default function CircleAllianceBadge({ className = "" }: { className?: string }) {
    if (OFFICIAL_BADGE) {
        return (
            <a
                href={CIRCLE_ALLIANCE_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="SubScript in the Circle Alliance Directory (opens in a new tab)"
                className={`flex w-fit items-center transition-opacity hover:opacity-80 ${className}`}
            >
                <Image
                    src={OFFICIAL_BADGE.src}
                    alt="Circle Alliance Member"
                    width={OFFICIAL_BADGE.width}
                    height={OFFICIAL_BADGE.height}
                    className="h-10 w-auto"
                />
            </a>
        );
    }

    if (!showPlaceholder) return null;

    return (
        <a
            href={CIRCLE_ALLIANCE_PROFILE_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Placeholder: replace with the official Circle Alliance Member badge from the Alliance Hub"
            className={`flex h-10 w-fit items-center gap-2 rounded-lg border border-dashed border-[#2775CA]/60 bg-[#2775CA]/[0.04] px-3 text-[11px] font-bold text-[#2775CA] ${className}`}
        >
            <span aria-hidden="true">◎</span>
            <span>Circle Alliance Member badge</span>
            <span className="rounded bg-[#2775CA]/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider">Placeholder</span>
        </a>
    );
}
