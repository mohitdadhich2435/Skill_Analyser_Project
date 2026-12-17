# Vernacular AI Skill-Gap Analyzer & Blue/Green-Collar Job Matcher
SkillSetu AI is a Hindi/English job matching platform for rural youth and freshers. It combines a verified skill catalogue, server-side eligibility scoring and optional OpenAI assistance.

## Setup
1. Start MongoDB.
2. Backend: `cd backend`, copy `.env.example` to `.env`, set MongoDB and JWT secrets, then `npm install`, `npm run seed`, `npm run dev`.
3. Frontend: `cd frontend`, `npm install`, `npm run dev`.
4. Open `http://localhost:5173`.

Minimum JWT secret length is 32 characters. AI keys are optional; manual profile and template explanations continue to work without them.

## Environment variables
`PORT`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OPENAI_API_KEY`, `OPENAI_EXTRACT_MODEL`, `OPENAI_TRANSCRIBE_MODEL`, `CLIENT_URL` or `CLIENT_ORIGIN`.

## Commands
- `npm run seed` seeds 20 skills and 12 curated jobs.
- `npm test` runs scoring and authentication tests.
- `npm run dev` starts the backend.
- `cd frontend && npm run dev` starts the React app.

## API endpoints
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/skills` | Localized skills |
| GET | `/api/jobs` | Public/open job search |
| GET | `/api/jobs/:id` | Job detail |
| POST, PUT | `/api/jobs`, `/api/jobs/:id` | Create/edit jobs |
| PATCH, DELETE | `/api/jobs/:id/status`, `/api/jobs/:id` | Status/delete |
| GET | `/api/manage/jobs` | Employer/admin job dashboard |
| POST | `/api/profile/transcribe` | Audio transcription |
| POST | `/api/profile/extract` | Structured profile draft |
| POST, PUT | `/api/profile/confirm`, `/api/profile` | Confirm/manual profile |
| GET | `/api/profile/me` | Current profile |
| GET | `/api/matches` | Ranked matches |
| GET | `/api/jobs/:id/skill-gap` | Gap and explanation |
| POST | `/api/jobs/:id/apply` | Apply |
| GET | `/api/applications/mine` | Jobseeker applications |
| PATCH | `/api/applications/:id/withdraw` | Withdraw |
| GET | `/api/manage/jobs/:jobId/applicants` | Applicants |
| GET | `/api/manage/applications/:id` | Applicant detail |
| PATCH | `/api/manage/applications/:id/status` | Update applicant status |

## 2-minute demo
1. Register as a jobseeker and open Profile.
2. Use text or audio, analyze, review skills, and confirm.
3. Open Jobs, choose a role, review the skill gap and apply.
4. Register/login as an employer and open Dashboard.
5. Review the applicant and change the status.