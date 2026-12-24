// src/utils/outreachTemplates.js
// Friendly, low-friction 1-click coach intro message generator for high school athletes.

import { getPlayerProfileUrl } from '../config/site';

export function getAthleteFirstName(athlete) {
  const raw = String(athlete?.name || '').trim();
  if (!raw) return '';
  return raw.split(/\s+/)[0] || '';
}

export function getAthleteFilmLink(athlete) {
  return String(
    athlete?.hudlLink ||
      athlete?.highlightUrl ||
      athlete?.videoUrl ||
      athlete?.filmLink ||
      ''
  ).trim();
}

/**
 * Builds a friendly introductory message pre-filled from the athlete's real profile values:
 * First Name, Grad Year, Position, State, Profile Link, Film Link.
 */
export function buildFriendlyIntroTemplate(athlete = {}, { coachName = '', schoolName = '' } = {}) {
  const firstName = getAthleteFirstName(athlete) || '[First Name]';
  const gradYear = athlete?.gradYear ? String(athlete.gradYear) : '[Grad Year]';
  const position = athlete?.primaryPos || athlete?.pos || '[Position]';
  const state = athlete?.state ? String(athlete.state).toUpperCase() : '[State]';
  const profileLink = getPlayerProfileUrl(athlete?.id);
  const filmLink = getAthleteFilmLink(athlete) || '[Add your highlight film link]';

  const cleanCoach =
    coachName && coachName !== 'TBA'
      ? `Coach ${String(coachName).trim().split(/\s+/).pop()}`
      : 'Coach';
  const schoolPhrase = schoolName
    ? `${schoolName}'s women's flag football program`
    : "your women's flag football program";

  return (
    `Hi ${cleanCoach},\n\n` +
    `My name is ${firstName}, and I'm a Class of ${gradYear} ${position} from ${state}. ` +
    `I'm really interested in ${schoolPhrase} and would love to learn more about your recruiting process and upcoming camps.\n\n` +
    `RushLine Profile: ${profileLink}\n` +
    `Highlight Film: ${filmLink}\n\n` +
    `Thank you for your time!\n` +
    `${firstName}`
  );
}
