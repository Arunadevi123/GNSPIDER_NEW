import axios from 'axios';
import { API_BASE_URL } from '../../api/baseUrl';

export interface Person { employeeId: string; name: string; designation?: string; location?: string; date: string; daysUntil: number }
export interface Anniversary extends Person { joined: string; years: number }
export interface NewJoiner { employeeId: string; name: string; designation?: string; department?: string; location?: string; date: string; daysAgo: number }
export interface Celebrations {
  today: string; name: string;
  birthdays: Person[]; anniversaries: Anniversary[];
  myBirthday: boolean; myAnniversary?: Anniversary;
  newJoiners: NewJoiner[]; myJoining?: NewJoiner;
  company?: { name: string; foundedDate?: string; date: string; daysUntil: number; years?: number };
}

export async function loadCelebrations(): Promise<Celebrations> {
  const response = await axios.get<Celebrations>(`${API_BASE_URL}/attendance/celebrations`, { withCredentials: true });
  return response.data;
}

/** True only the first time it is asked for this person on this day, so logging in again does not repeat the welcome. */
export function claimDailyBlast(userId: string, today: string): boolean {
  const key = `gn-celebration-blast-day-${userId.toLowerCase()}`;
  try {
    if (localStorage.getItem(key) === today) return false;
    localStorage.setItem(key, today);
    return true;
  } catch { return false; /* storage blocked: skip the blast */ }
}

export const QUOTES: { text: string; author: string }[] = [
  { text: 'Quality is not an act, it is a habit.', author: 'Aristotle' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { text: 'Talent wins games, but teamwork and intelligence win championships.', author: 'Michael Jordan' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'It always seems impossible until it’s done.', author: 'Nelson Mandela' },
  { text: 'Excellence is not a skill, it’s an attitude.', author: 'Ralph Marston' },
  { text: 'Great things in business are never done by one person. They’re done by a team of people.', author: 'Steve Jobs' },
  { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { text: 'Don’t watch the clock; do what it does. Keep going.', author: 'Sam Levenson' },
  { text: 'The best way to predict the future is to create it.', author: 'Peter Drucker' },
  { text: 'Alone we can do so little; together we can do so much.', author: 'Helen Keller' },
  { text: 'Dream big. Start small. Act now.', author: 'Robin Sharma' },
  { text: 'You don’t have to be great to start, but you have to start to be great.', author: 'Zig Ziglar' },
  { text: 'Hard work beats talent when talent doesn’t work hard.', author: 'Tim Notke' },
  { text: 'Believe you can and you’re halfway there.', author: 'Theodore Roosevelt' },
  { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
  { text: 'Every accomplishment starts with the decision to try.', author: 'John F. Kennedy' },
  { text: 'Discipline is the bridge between goals and accomplishment.', author: 'Jim Rohn' },
  { text: 'The only way to do great work is to love what you do.', author: 'Steve Jobs' },
  { text: 'Progress, not perfection.', author: 'Unknown' },
];

/** Motivation shown to someone in their first week. */
export const WELCOME_QUOTES: { text: string; author: string }[] = [
  { text: 'Every expert was once a beginner. Ask questions, learn fast and enjoy the journey.', author: 'GenNext' },
  { text: 'Coming together is a beginning, staying together is progress, and working together is success.', author: 'Henry Ford' },
  { text: 'The beginning is the most important part of the work.', author: 'Plato' },
  { text: 'Great things never came from comfort zones.', author: 'Unknown' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
];

export const quoteIndexFor = (iso: string) => Math.floor(new Date(`${iso}T00:00:00`).getTime() / 86_400_000) % QUOTES.length;

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

export const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
