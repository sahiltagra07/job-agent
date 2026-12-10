#!/usr/bin/env node
// Print a stable job id.  Usage: node scripts/job-id.mjs --company "Acme" --title "Senior RN Engineer" [--url URL]
import { jobId, parseArgs } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (!args.company || !args.title) {
  console.error('Usage: job-id.mjs --company <name> --title <title> [--url <url>]');
  process.exit(2);
}
console.log(jobId({ company: args.company, title: args.title, url: args.url === true ? undefined : args.url }));
