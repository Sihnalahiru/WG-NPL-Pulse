import { useMemo, useEffect, useState } from 'react';

interface UserAvatarProps {
  name: string;
  sizeClass?: string;
}

const USER_IMAGE_ALIASES: Record<string, string[]> = {
  kawidi: ['Kawidi', 'kawidi', 'kavidik'],
  kavidik: ['Kawidi', 'kawidi', 'kavidik'],
  kavidi: ['Kawidi', 'kawidi', 'kavidik'],
  kavindi: ['Kawidi', 'kawidi', 'kavidik'],
  mihiranga: ['mihirangah', 'mihiranga'],
  mihirangah: ['mihirangah', 'mihiranga'],
  darshika: ['darshikasa', 'darshika'],
  darshikasa: ['darshikasa', 'darshika'],
  maduranga: ['madurangab', 'maduranga'],
  madurangab: ['madurangab', 'maduranga'],
  kavishka: ['kavishkat', 'kavishka'],
  kavishkat: ['kavishkat', 'kavishka'],
  ramesh: ['rameshl', 'ramesh'],
  rameshl: ['rameshl', 'ramesh'],
  shanuka: ['shanukama', 'shanuka'],
  shanukama: ['shanukama', 'shanuka'],
  madusanka: ['madusankal', 'madusanka'],
  madusankal: ['madusankal', 'madusanka'],
  chathuri: ['chathuri'],
  gavindi: ['gavindi'],
  manisha: ['manisha'],
  minula: ['minula'],
  sathsarani: ['sathsarani'],
  shadeeshan: ['shadeeshan'],
  tashmi: ['tashmi'],
};

function resolveBaseUrlPrefix(): string {
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  return rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
}

export function UserAvatar({ name, sizeClass = 'w-8 h-8 text-xs' }: UserAvatarProps) {
  // Strip any leading "RO:" or "MO:" prefix (e.g. "RO: Lahiru" -> "Lahiru")
  const cleanName = (name || '')
    .replace(/^(ro|mo)\s*:\s*/i, '')
    .trim();

  const candidates = useMemo(() => {
    if (!cleanName) return [];
    const lower = cleanName.toLowerCase();
    const noSpaceLower = lower.replace(/\s+/g, '');
    const alphabetic = lower.replace(/[^a-z]/g, '');
    const firstToken = alphabetic ? lower.split(/[^a-z]+/).filter(Boolean)[0] || '' : '';

    const aliasCandidates: string[] = [];
    for (const key of [noSpaceLower, alphabetic, firstToken]) {
      if (key && USER_IMAGE_ALIASES[key]) {
        aliasCandidates.push(...USER_IMAGE_ALIASES[key]);
      }
    }
    if (firstToken) {
      Object.entries(USER_IMAGE_ALIASES).forEach(([k, vals]) => {
        if (k.startsWith(firstToken) || firstToken.startsWith(k)) {
          aliasCandidates.push(...vals);
        }
      });
    }

    const baseNames = Array.from(
      new Set([
        ...aliasCandidates,
        cleanName,
        lower,
        noSpaceLower,
        alphabetic,
        ...(firstToken ? [firstToken] : []),
      ]),
    ).filter(Boolean);

    const extensions = ['png', 'jpg', 'jpeg', 'webp'];
    const basePrefix = resolveBaseUrlPrefix();
    const urls: string[] = [];
    for (const base of baseNames) {
      for (const ext of extensions) {
        urls.push(`${basePrefix}images/user/${encodeURIComponent(base)}.${ext}`);
      }
    }
    return urls;
  }, [cleanName]);

  const [candidateIndex, setCandidateIndex] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCandidateIndex(0);
    setFailed(false);
  }, [cleanName]);

  const initials = cleanName
    ? cleanName
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : '?';

  if (!cleanName || failed || cleanName === '—' || candidates.length === 0) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold flex items-center justify-center shrink-0 select-none`}
        title={cleanName}
      >
        {initials}
      </div>
    );
  }

  const src = candidates[candidateIndex] ?? candidates[0];

  return (
    <img
      src={src}
      alt={cleanName}
      title={cleanName}
      className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
      onError={() => {
        if (candidateIndex + 1 < candidates.length) {
          setCandidateIndex((prev) => prev + 1);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
