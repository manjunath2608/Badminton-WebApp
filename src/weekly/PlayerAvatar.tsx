export function PlayerAvatar({ name, tone }: { name: string; tone: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join('').toLocaleUpperCase('sv');
  return <span className={'wk-avatar tone-' + tone} aria-hidden="true">{initials}</span>;
}
