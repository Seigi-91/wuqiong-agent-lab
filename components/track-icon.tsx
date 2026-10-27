import { BookOpen, ClipboardList, Microscope, UsersRound } from 'lucide-react';
export function TrackIcon({ track, size = 26 }: { track: string; size?: number }) {
  const Icon = track === 'learn' ? BookOpen : track === 'research' ? Microscope : track === 'life' ? ClipboardList : UsersRound;
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;
}
