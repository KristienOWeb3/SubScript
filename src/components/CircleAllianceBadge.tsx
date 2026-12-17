import Image from "next/image";

/*
 * Official "Circle Alliance Program" member badge, shown in the landing page footer.
 *
 * The SVG in /public/badges/ is Circle's own file, copied byte for byte. Circle's rules for it
 * (Alliance Program terms, Section A(2), and the asset notes Circle sent with the files):
 *   - badges are for web pages and decks; the member banner is for social posts only,
 *   - use the file exactly as provided: no recolouring, cropping, redrawing, re-optimising or added text,
 *   - don't combine it with SubScript's logo or other branding,
 *   - it shows participation in the program only, never that Circle endorses or sponsors SubScript,
 *   - take it down promptly if Circle asks or membership ends.
 * Circle supplies a white and a dark version; the dark one is used because the footer is cream (#FFFFF0)
 * and the white pill would barely show against it.
 */
const BADGE = { src: "/badges/circle-alliance-member-dark.svg", width: 400, height: 101 };

/* SubScript's public listing in the Circle Alliance Directory. */
export const CIRCLE_ALLIANCE_PROFILE_URL = "https://partners.circle.com/partner/subscript";

export default function CircleAllianceBadge({ className = "" }: { className?: string }) {
    return (
        <a
            href={CIRCLE_ALLIANCE_PROFILE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="SubScript in the Circle Alliance Directory (opens in a new tab)"
            className={`flex w-fit items-center transition-opacity hover:opacity-80 ${className}`}
        >
            <Image
                src={BADGE.src}
                alt="Circle Alliance Program member"
                width={BADGE.width}
                height={BADGE.height}
                unoptimized
                className="h-10 w-auto"
            />
        </a>
    );
}
