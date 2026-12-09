import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 1_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
const BLOCKED_IPV4_RANGES = [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
];

export class UnsafeUrlError extends Error {}

function isBlockedIpv4(address) {
    const value = address.split(".").reduce((result, octet) => (result * 256) + Number(octet), 0) >>> 0;

    return BLOCKED_IPV4_RANGES.some(([range, prefix]) => {
        const rangeValue = range.split(".").reduce((result, octet) => (result * 256) + Number(octet), 0) >>> 0;
        const mask = (0xffffffff << (32 - prefix)) >>> 0;
        return (value & mask) === (rangeValue & mask);
    });
}

function ipv6ToBigInt(address) {
    let normalized = address.toLowerCase();

    if (normalized.includes(".")) {
        const separator = normalized.lastIndexOf(":");
        const octets = normalized.slice(separator + 1).split(".").map(Number);
        if (octets.length !== 4 || octets.some((octet) => octet < 0 || octet > 255)) {
            return null;
        }
        const high = ((octets[0] << 8) | octets[1]).toString(16);
        const low = ((octets[2] << 8) | octets[3]).toString(16);
        normalized = `${normalized.slice(0, separator)}:${high}:${low}`;
    }

    const sections = normalized.split("::");
    if (sections.length > 2) {
        return null;
    }

    const left = sections[0] ? sections[0].split(":") : [];
    const right = sections.length === 2 && sections[1] ? sections[1].split(":") : [];
    const missingGroups = 8 - left.length - right.length;
    if ((sections.length === 1 && missingGroups !== 0) || (sections.length === 2 && missingGroups < 1)) {
        return null;
    }

    const groups = [...left, ...Array(missingGroups).fill("0"), ...right];
    if (groups.some((group) => !/^[\da-f]{1,4}$/.test(group))) {
        return null;
    }

    return groups.reduce((result, group) => (result << 16n) | BigInt(`0x${group}`), 0n);
}

function isBlockedIpv6(address) {
    const value = ipv6ToBigInt(address);
    if (value === null) {
        return true;
    }

    const first32 = Number(value >> 96n);
    // Exclude non-global and special-use blocks, including documentation and tunnel ranges.
    return (
        (value >> 125n) !== 1n ||
        first32 === 0x20010db8 ||
        (first32 & 0xfffffe00) === 0x20010000 ||
        (first32 >>> 16) === 0x2002 ||
        (value >> 108n) === 0x3fff0n
    );
}

export function parsePublicUrl(value) {
    if (typeof value !== "string" || value.length > 2048) {
        throw new UnsafeUrlError("URL is invalid.");
    }

    let url;
    try {
        url = new URL(value);
    } catch {
        throw new UnsafeUrlError("URL is invalid.");
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.port ||
        isIP(hostname) ||
        hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".local") ||
        hostname.endsWith(".internal")
    ) {
        throw new UnsafeUrlError("Only public HTTP(S) URLs on standard ports are allowed.");
    }

    return url;
}

async function resolvePublicAddress(hostname) {
    let addresses;
    try {
        addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
        throw new Error("Unable to resolve the requested host.");
    }

    const publicAddress = addresses.find(({ address, family }) => (
        family === 4 ? !isBlockedIpv4(address) : family === 6 && !isBlockedIpv6(address)
    ));
    if (!publicAddress) {
        throw new UnsafeUrlError("The URL must resolve only to public IP addresses.");
    }

    return publicAddress;
}

function requestOnce(url, { address, family }) {
    const client = url.protocol === "https:" ? https : http;

    return new Promise((resolve, reject) => {
        const request = client.request(url, {
            method: "GET",
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
            },
            lookup(_hostname, options, callback) {
                if (options?.all) {
                    callback(null, [{ address, family }]);
                } else {
                    callback(null, address, family);
                }
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }, (response) => {
            const chunks = [];
            let size = 0;
            const contentLength = Number(response.headers["content-length"]);
            if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
                const error = new Error("The requested page is too large.");
                request.destroy(error);
                reject(error);
                return;
            }

            response.on("data", (chunk) => {
                size += chunk.length;
                if (size > MAX_RESPONSE_BYTES) {
                    const error = new Error("The requested page is too large.");
                    request.destroy(error);
                    reject(error);
                    return;
                }
                chunks.push(chunk);
            });
            response.on("end", () => resolve({
                status: response.statusCode || 502,
                headers: response.headers,
                body: Buffer.concat(chunks).toString("utf8"),
            }));
            response.on("error", reject);
        });

        request.on("error", reject);
        request.end();
    });
}

export async function fetchPublicUrl(value) {
    let url = parsePublicUrl(value);

    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
        const address = await resolvePublicAddress(url.hostname);
        const response = await requestOnce(url, address);
        const location = response.headers.location;

        if ([301, 302, 303, 307, 308].includes(response.status) && location) {
            if (redirects === MAX_REDIRECTS) {
                throw new Error("The requested page exceeded the redirect limit.");
            }
            url = parsePublicUrl(new URL(location, url).toString());
            continue;
        }

        return response;
    }

    throw new Error("Unable to fetch the requested page.");
}
