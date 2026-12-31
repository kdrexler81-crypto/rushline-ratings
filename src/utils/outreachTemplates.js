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

/**
 * Builds 2 plainspoken, parent-safe email templates for the Parent Portal
 * (1. Initial Introduction Email, 2. Post-Event / Combine Follow-Up).
 * Copy-only — zero auto-send side effects.
 */
export function buildParentOutreachTemplates(athlete = {}) {
  const fullName = String(athlete?.name || '').trim() || '[Athlete Full Name]';
  const position = [athlete?.primaryPos || athlete?.pos, athlete?.secondaryPos]
    .filter(Boolean)
    .join(' / ') || '[Position]';
  const gradYear = athlete?.gradYear ? String(athlete.gradYear) : '[Grad Year]';
  const gpa =
    athlete?.gpa && String(athlete.gpa).trim() !== '' && String(athlete.gpa).trim().toUpperCase() !== 'N/A'
      ? String(athlete.gpa).trim()
      : '[Add GPA]';
  const schoolOrClub =
    [athlete?.highSchool, athlete?.externalClub]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' / ') || '[High School / Club Team]';
  const filmLink = getAthleteFilmLink(athlete);
  const profileLink = getPlayerProfileUrl(athlete?.id);
  const verifiedEvent = String(athlete?.verifiedEvent || '').trim();
  const sprint = String(athlete?.verifiedMetrics?.sprint || athlete?.metrics?.sprint || '').trim();
  const shuttle = String(athlete?.verifiedMetrics?.shuttle || athlete?.metrics?.shuttle || '').trim();

  const introLines = [
    `Subject: ${gradYear} ${position} Prospect — ${fullName} (${schoolOrClub})`,
    '',
    'Coach [Last Name],',
    '',
    `My name is ${fullName}, and I am a Class of ${gradYear} ${position} playing for ${schoolOrClub} (GPA: ${gpa}). I am very interested in [College Name]'s women's flag football program and would appreciate learning more about your recruiting needs and upcoming prospect days.`,
    '',
    `RushLine Ratings Profile: ${profileLink}`,
  ];
  if (filmLink) {
    introLines.push(`Highlight Film: ${filmLink}`);
  }
  introLines.push(
    '',
    'I have CC’d my parent/guardian on this note per recruiting compliance best practices. Thank you for your time and consideration!',
    '',
    'Best regards,',
    fullName,
    `Class of ${gradYear} | ${position}`
  );

  const metricsBits = [];
  if (sprint) metricsBits.push(`40-Yd: ${sprint}`);
  if (shuttle) metricsBits.push(`5-10-5 Shuttle: ${shuttle}`);
  const metricsSummary =
    metricsBits.length > 0
      ? `Updated verified marks (${metricsBits.join(' • ')}) are now live on her profile.`
      : 'Updated combine metrics and highlight film are now live on her profile.';
  const eventPhrase = verifiedEvent
    ? `following ${verifiedEvent}`
    : 'following our recent combine evaluation';

  const followUpLines = [
    `Subject: Updated Verified Metrics — ${fullName} (Class of ${gradYear} ${position})`,
    '',
    'Coach [Last Name],',
    '',
    `I wanted to share a quick update for ${fullName} (Class of ${gradYear} ${position}, GPA: ${gpa}) ${eventPhrase}. ${metricsSummary}`,
    '',
    `Verified RushLine Profile: ${profileLink}`,
  ];
  if (filmLink) {
    followUpLines.push(`Highlight Film: ${filmLink}`);
  }
  followUpLines.push(
    '',
    'We would love to stay on your radar for upcoming camps or campus visits. My parent/guardian is CC’d on this email.',
    '',
    'Thank you,',
    fullName,
    `Class of ${gradYear} | ${position}`
  );

  return [
    {
      id: 'intro',
      title: 'Initial Introduction Email',
      subtitle: 'First outreach to a college coach with academics, film, and profile link',
      body: introLines.join('\n'),
    },
    {
      id: 'followup',
      title: 'Post-Event / Combine Follow-Up',
      subtitle: 'Share newly verified laser combine times and updated profile link',
      body: followUpLines.join('\n'),
    },
  ];
}
