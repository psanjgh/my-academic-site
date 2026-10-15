export interface Bio {
    name: string;
    avatar: string;
    shortBio?: string;
    shortBio_zh?: string;
    institution?: string;
}

export interface CVItem {
  institution: string;
  period: string;
  description: string;
  description_zh?: string;
}

export interface EducationItem extends CVItem {
  degree: string;
  thesis?: string;
}

export interface ExperienceItem extends CVItem {
  role: string;
}

export interface AwardItem {
  title: string;
  from: string;
  from_zh?: string;
  year: string;
  detail: string;
  detail_zh?: string;
}

export interface ConferenceItem {
  type: string;
  title: string;
  event: string;
  date: string;
  abstract?: string;
}

export interface CV {
  name: string;
  title: string;
  experience?: ExperienceItem[];
  education?: EducationItem[];
  awards?: AwardItem[];
  conferences?: ConferenceItem[];
}

export interface BasePage {
  title: string;
  description?: string;
  tags: string[];
}

export interface Blog extends BasePage {
  date: string;
  author?: string;
}

export interface Project extends BasePage {
  date: string;
  external_url?: string;
}

export interface Publication extends BasePage {
  date: string;
  author?: string;
  journal?: string;
  external_url?: string;
}

export interface Talk extends BasePage {
  date: string;
  event?: string;
  external_url?: string;
}

export interface Teaching extends BasePage {
  date?: string;
  institution?: string;
  external_url?: string;
}