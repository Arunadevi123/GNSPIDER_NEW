/**
 * GenNext policy handbook content — copied word for word from GenNext_Policies.pdf.
 * Do not reword: the text must match the PDF exactly.
 *
 * Each chapter is one policy module. A section is one labelled box from the
 * handbook (heading '' = a box that has no label in the PDF). Section `body`
 * items render as:
 *   - string            → a bullet point (•)
 *   - { p: string }     → a plain paragraph (no bullet)
 *   - { sub: string }   → an indented "o" sub-point
 *   - PolicyTable       → a small table (columns: [] = no header row)
 * The book paginates everything automatically, so sections can be any length.
 */

export interface PolicyTable {
  table: { columns: string[]; rows: string[][] };
}
export type PolicyPara = string | { p: string } | { sub: string } | PolicyTable;

export interface PolicySection {
  heading: string;
  body: PolicyPara[];
}

export interface PolicyChapter {
  id: string;
  title: string;
  /** Short name used in the contents list and tabs; `title` is the exact PDF heading. */
  shortTitle: string;
  effectiveFrom: string;
  sections: PolicySection[];
}

const EFFECTIVE = '1st Jan 2025';
const FULL_TIME = { p: 'Employees who are Joined as Full Time Employee in GenNext PLM.' };

export const HR_NOTE =
  'Note: For any further clarifications, employees may contact the HR Department';

const PMS_PROCESS = [
  'Performance Measurement System (PMS) will be initiated by HR to the applicable employees at the time of the respective appraisal Cycle',
  'PMS forms will be filled with Self Rating, Project contribution and Future Goals details and the same will be submitted to respective Reporting Manager by Employee.',
  'Reporting Manager will have the Rating related discussion with each reporting employee and finalize the Rating.',
  'Final Rating will be approved and Submitted to HR by the respective Reporting Manager',
  'HR will share the revision PMS Summary to each applicable employee',
  'Followed by the PMS Summary, Revision letter will be shared to each employee',
];

export const POLICY_CHAPTERS: PolicyChapter[] = [
  {
    id: 'code-of-conduct',
    title: 'General Code of Conduct',
    shortTitle: 'Code of Conduct',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          { p: 'This policy defines the General Code of Conduct to be followed by employees.' },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'General',
        body: [
          {
            p: 'Along with other obligations set under this handbook and other applicable policies, you are also required to follow and adhere to the following codes:',
          },
          'Be proactive about performing your duties and responsibilities mentioned under this handbook and the contract signed by you.',
          'Decisions made, and actions taken, by you must be consistent with Company values and Company objectives.',
          'Company is focused on delivering long-term value to its employees, stakeholders, and society. It is expected that you will do what is right to support the long-term goals of the Company.',
          'If you are ever in doubt about a decision, it should be escalated to a higher level of management for broader consideration.',
          'Should you see any deviation from the principles mentioned under this handbook, it is expected that you will utilize appropriate channels to report the violation.',
        ],
      },
      {
        heading: 'Equal Opportunity',
        body: [
          'Our employment policy is based upon individual merit and qualifications directly related to professional competence. We also make all reasonable accommodations to meet our obligations under the laws protecting the rights of the disabled.',
          'We promote a diverse, inclusive, and equal workplace. Every employee of the Company is expected to treat everyone with whom we have contact with dignity, courtesy, and respect.',
          'We promote a diverse, inclusive, and equal workplace. Every employee of the Company is expected to treat everyone with whom We have contact with dignity, courtesy, and respect.',
          'We do not discriminate against any person because of their gender, caste, religion, age, nationality, sexual orientation, disability, or any other trait protected by law, concerning any terms of employment such as hiring, promotion, transfer, compensation, and benefits, etc.',
          'It is expected that the managers/supervisors shall take employment-related decisions based only on the merit of the person and not discriminate against any person because of their personal characteristics/traits.',
          'In accordance with the provisions of the Rights of Persons with Disabilities Act, 2016 and rules thereunder, the Company thrives to ensure that the work environment is free from any discrimination against any persons with disabilities and expects the same from all employees working for the Company',
        ],
      },
      {
        heading: 'Immigration Issues',
        body: [
          'The employees who are immigrants from other countries shall always abide by the rules and regulations issued by the Ministry of Home Affairs (MHA). Any changes or conversion of employment visa shall be intimated to the concerned authorities on time. The newly joined employee shall submit the required documents including a valid employment visa within 3 (three) days from the joining date.',
        ],
      },
      {
        heading: 'Compliance with Laws',
        body: [
          "a. All the employees are expected to comply with all Company's policies, procedures, and regulations.",
          'b. We are a law-abiding company, and all the employees of the Company are expected to know and understand the legal obligations and act within the bounds of applicable laws, rules, and regulations of the localities where the Company does business.',
          'c. Company Employee shall comply with all applicable privacy laws including IT Act, 2000 and the rules thereunder, Consumer Protection Act 2019, General Data Protection Regulation (GDPR), California Consumer Privacy Act (CCPA), and so on.',
          "d. Company Employee must comply with all localities' anti-corruption laws where the Company does business, including The Prevention of Corruption Act, 1988 in India.",
          'e. Where any provision of the Handbook conflicts or is inconsistent with applicable laws, the provisions of that law must be complied with and override this Handbook.',
          'f. Violation of applicable government laws, rules, and regulations may subject us to individual criminal or civil liability. Such individual violations may also subject the Company to civil or criminal liability, to the loss of reputation or business, and both these events may attract disciplinary action by the Company.',
        ],
      },
      {
        heading: 'Political Neutrality',
        body: [
          'The Employees have the right to political expression. But in no case, such affiliation shall affect the performance or judgment of the employee while at duty.',
          "The participation in political activities must be conducted on the employee's own time and should in no way suggest Company support. Employees may not use the Company name, equipment, or resources for making, copying, or distributing political materials or messages.",
          'You should not identify yourself as a representative of the Company in political activity, nor in any communication on social media or to the media.',
          'The Employees are required to act in the course of their duties in a politically neutral manner. This means the employees must keep their jobs out of their politics and their politics out of their jobs.',
        ],
      },
    ],
  },
  {
    id: 'work-hours',
    title: 'Work Hours Policies',
    shortTitle: 'Work Hours',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Work Hours Policies to be followed by employees. The Policy details the terms and conditions related to Ethics & Integrity to be followed while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Work Schedule',
        body: [
          'a. To ensure adequate staffing, positive employee morale, and meet expected productivity standards throughout the organization, you will be held accountable for adhering to your work schedule. In case you are unable to meet the schedules, you must take prior written consent from your supervisor/manager for schedule changes.',
          'b. You will be required to work such hours and schedule as communicated to you by the Company. Generally, your work hours and schedule will be set out in your employment agreement but may be varied in accordance with your employment agreement as reasonably required by us.',
          'c. An Employee is deemed absent when he/she is unavailable for work as assigned/scheduled and such time off was not scheduled/approved in advance by the concerned supervisor/manager.',
          'd. An employee who fails to call in and report to work as scheduled for 7 (seven) consecutive scheduled workdays will be deemed as having abandoned their position and employment may be terminated at the discretion of the Company.',
          "e. Employees who engage in a pattern of frequent or excessive absenteeism or tardiness may be disciplined or terminated, at the Company's sole and exclusive discretion.",
        ],
      },
      {
        heading: 'Overtime',
        body: [
          'All employees are required to work 9 (nine) hours per day from Monday to Friday except on the designated holidays where the workplace is located.',
          'Both the Company and employees shall endeavour to reduce the overtime work. All overtime must be approved and authorized before being worked. Employees required to work overtime will be given advance notice except in emergencies.',
        ],
      },
    ],
  },
  {
    id: 'work-behavior',
    title: 'Work Behavior Policy',
    shortTitle: 'Work Behavior',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Behaviour & Culture at Workplace for employees. The Policy details the terms and conditions to be ensured while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Personal Appearance',
        body: [
          'Every Employee must maintain an appropriate standard of dress and personal appearance at work and professionally always conduct themselves both within the workplace and when representing the Company.',
          "The appearance of an Employee while working for the Company contributes to Our reputation and the development of Our business. All Employees are required to be neat, clean, and tidy and of smart appearance in a way to present themselves at all times in accordance with their professional status and dress in a manner appropriate to their role, whether working on Company's premises or elsewhere.",
          "The Employee who occupies roles that require protective/safety clothing or footwear is obliged to wear this clothing while carrying out their duties as required by law or by the Company's rules.",
          "Any Employee who disregards these rules will be subject to disciplinary action. However, it is anticipated that minor breaches of the handbook will be dealt with as informally as possible. In serious cases, where an Employee's appearance in the Company's view transgresses the limits, the Employee will be asked to change the dress and, in these circumstances, the Employee will not be paid for the duration of such absence from the work. The employee will be asked to change the dress, and, in these circumstances, the Employee will not be paid for the duration of such absence from work.",
        ],
      },
      {
        heading: 'Office Decorum',
        body: [
          'All the employees are required to be cooperative, organized, disciplined, and contribute to the overall office ambiance in a positive manner. All communication within or outside the Company shall be handled professionally and courteously.',
          'Employees are prohibited from using any brutal language or arguing with their colleagues in the Company',
          'Every employee shall take proper care to keep his surroundings, desks, etc. clean.',
          "Avoid unnecessary loitering/hanging around individually or in groups in the office or at each other's workstations.",
          'Employees away from their seats for longer intervals may please switch off the lights, fans, computers/monitors, etc., that are being used by them.',
          'For working on off days, do take prior permission from your Project Manager and HR and intimate the same to HR.',
        ],
      },
      {
        heading: '',
        body: [
          'The Employees are prohibited from accepting gifts of any kind, that are offered by vendors, suppliers, customers, potential employees, potential vendors, and suppliers or any other individual or organization at any time, on or off the work premises except as specifically allowed under this handbook.',
        ],
      },
      {
        heading: 'Receiving Gifts',
        body: [
          '"Gift" under this clause would include any gratuitous non-monetary benefits that the employees can use or consume.',
          'The Employee shall not accept any gifts of value more than Rs. 1,000/- (Rupees one thousand only). All the gifts with a value above 1,000/- (Rupees one thousand only) are to be reported to the Project Manager.',
          'The Employees are allowed to accept the following types of gifts:',
          'The gifts are exchanged during the festival and ceremonial occasions, articles of office use like stationeries, and desk accessories with the logo of the donor.',
          'The following gifts are never appropriate and should never be accepted by the Employee:',
          'The monetary benefit of any value under any circumstance; gift of cash/gold/other precious metals or stones; gifts are given in the form of service or other non-cash benefits.',
          'If an employee receives a gift in violation of this handbook, such Employee shall report such an incident to the Project Manager and shall follow the following procedure:',
          'The Employee shall immediately report the receipt of such gift to the Supervisor Employees should consult the Ethics Committee Chairman when in doubt.',
        ],
      },
    ],
  },
  {
    id: 'probation',
    title: 'Probation Policy',
    shortTitle: 'Probation',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Probation duration for employees. The Policy details the duration and other terms for the job confirmation after joined GenNext PLM.',
          },
        ],
      },
      {
        heading: 'Applicability',
        body: [{ p: 'Employees who are Joined as Full-Time Employee in GenNext PLM.' }],
      },
      { heading: 'Duration', body: ['3 Months for New Joiners', '6 Months for Freshers'] },
      {
        heading: 'Coverage & Conditions',
        body: [
          'Putting employees under probation is a system to gauge the performance of new entrants, it is the preliminary step in setting the quality of performance among the team. The probation period helps both the Company and employee to assess suitability for employment.',
          'At the end of the probation period, based on periodic feedback, an appraisal would be conducted. If the employee is given a satisfactory rating, he/she will be confirmed in writing. If the work is found unsatisfactory, the probation period may be extended for another period at the discretion of the Company. If the work is found poor the services may be terminated at the discretion of the Company.',
          'During the probationary period, employment may be terminated by you or us for any reason whatsoever, with or without cause, after giving the following notice: 90 Days.',
          'During the probationary period, the employees may not be eligible for the general employee benefits, unless otherwise mentioned in the appointment letter.',
        ],
      },
    ],
  },
  {
    id: 'compensation',
    title: 'Compensation & Benefits',
    shortTitle: 'Compensation & Benefits',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [{ p: 'This policy defines the Compensation and Benefits for employees.' }],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Compensation',
        body: [
          'Your compensation will be as mentioned under the employment agreement entered with you.',
          "The Company shall pay employees monthly, less the usual and necessary statutory and other deductions payable in accordance with the Company's standard payroll practices.",
          'The payment of salaries will be made as follows: Before the 10th of every month.',
          'Compensation increases are given by the Company at its discretion in consideration of various factors, including your performance review.',
        ],
      },
      {
        heading: 'Provident Funds',
        body: [
          'All the employees to whom the Employee Provident Fund (EPF) and the Employee Pension Scheme (EPS) shall join the scheme according to the Employee Provident Funds and Miscellaneous Provisions Act, 1952.',
          "Under the EPF scheme, an employee must pay a certain contribution towards the scheme, and an equal contribution is paid by the Company. The Employee gets a lump sum amount including self and Company's contribution with interest on both, on retirement.",
          'Upon joining, the employee shall furnish the requisite details to join EPF and are also required to make the nomination of a person(s) conferring the right to receive the amount that may stand to his/her credit in the event of his/her death.',
          "In case of the employee is employed in another entity prior to joining the Company, then such employee shall apply for transfer of his/her past PF accumulations to the new account on this Company's PF account using UAN (Universal Account Number).",
          'UAN is allotted by EPFO (Employees Provident Fund Organization). The UAN act as a single platform for collecting and storing member IDs allotted to an employee by different establishments.',
        ],
      },
      {
        heading: 'Statutory Deductions',
        body: [
          'All statutory deductions towards Provident Fund, Professional Tax, TDS, ESIC, etc. shall be affected from the payments made to the employees in accordance with rules and regulations of the government as applicable from time to time.',
          'You are required to submit valid documents/proof to inform Us about any investments/other schemes under which you are eligible to deduct tax liability. In case, if you fail to submit such proof/claim form within the timeframe provided, the Company will deduct such taxes as mentioned under the applicable statutory laws without any deductions.',
          'Each employee will receive a statement that itemizes, among other things, the gross pay, deductions, and the net pay received.',
        ],
      },
      {
        heading: 'Loan Facility',
        body: ['The Company does not provide any internal loan facilities to the employees.'],
      },
      {
        heading: 'Health Insurance',
        body: [
          "Company will provide the employee's health insurance to eligible employees and their eligible dependents.",
          'Employees enrolled in medical insurance plans are subject to eligibility rules and benefits outlined in each medical insurance plan document and may be required to pay a portion of the premium.',
          'At the time of joining the Company the employees will receive a benefits summary containing information about premiums and benefits coverage of available medical plans, the applicable enrolment deadline, and information on how to get assistance.',
          'Each employee will be notified of the annual open enrolment period. Employees may switch medical insurance plans, add or delete dependents, cancel coverage or begin participation during the annual open enrolments period.',
        ],
      },
    ],
  },
  {
    id: 'training',
    title: 'Training and Development Policies',
    shortTitle: 'Training & Development',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Training and Development Policies to be followed by employees. The Policy details the terms and conditions related to Ethics & Integrity to be followed while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Training',
        body: [
          'Training is an ongoing process to develop and improve the skills of each employee of the Company. We will arrange both internal and external training sessions from time to time as required.',
          'An annual training calendar is drafted based on the training needs and recommendations. Employees will be nominated to various training programs by their Heads/HR.',
          'Training is not limited to formal training sessions but will also include on-the-job and informal training opportunities like in-house training sessions. Once the application is made by the employee for any external training session, such application will be scrutinized by HR.',
          'Following the external training, employees should share the learning with their team members on a formal level. Employees should submit a copy of the training completion/certification/participation document to HR',
        ],
      },
      { heading: 'Process', body: PMS_PROCESS },
      { heading: 'Process', body: PMS_PROCESS },
    ],
  },
  {
    id: 'performance',
    title: 'Performance Measurement Policies',
    shortTitle: 'Performance Measurement',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Safety Policies to be followed by employees. The Policy details the terms and conditions related to Ethics & Integrity to be followed while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Appraisal Cycle',
        body: ['Cycle -1: April Month of Every Year', 'Cycle-2: October Month of Every Year'],
      },
      { heading: 'Process', body: PMS_PROCESS },
    ],
  },
  {
    id: 'remote-work-travel',
    title: 'Remote Work & travel Policy',
    shortTitle: 'Remote Work',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Privacy & Security to be followed by employees. The Policy details the terms and conditions related to Privacy & Security to be ensured while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: '',
        body: [
          {
            p: 'The Employee must follow the following procedures to be considered for Remote Work:',
          },
          'The employee who is eligible to work remotely can give an application with necessary details to her/his supervisor and shall also loop in the HR team in the mail.',
          'Before entering into any Remote Work Agreement, the Employee and manager/supervisor, with the assistance of the human resource department, will evaluate the suitability of such an arrangement, reviewing the following areas:',
          'The Employee and the Project Manager will discuss the job responsibilities and determine if the job is appropriate for the Remote Work arrangement.',
          'The Project Manager will approve the Remote Work on an ad hoc basis or regular basis as suitable.',
          'Such approval needs to be carefully reviewed in terms of the cost of providing equipment, health and safety, communication considerations, security and data protection, legal issues, reporting, and so on.',
          'Always, Remote Work will be subject to the continuing approval of the Project Manager. The Company reserves the right to withdraw Remote Work approval upon reasonable notice.',
          'The Employee who has been continuously employed in the Company for 6 Months shall be eligible for Remote Work.',
          'The compensation of the Employee while working remotely will be as per the terms of the employment agreement and any changes will be as agreed between the Employee and the Company in writing.',
          'It is the responsibility of the managers/supervisors to align the allowances stipulated to the Policy of the Company, ensuring funding/spending is controlled within respective business budgets and ensure ongoing compliance with the guidelines of the Policy.',
          'Employees must ensure that they are available over the telephone, email, and other messenger apps provided by the Company during working hours. The Employees must strictly follow the schedule as prescribed by the Company from time to time. This is to ensure that the collaboration with other employees, customers, and related entities is smooth. The Employee during the remote work period must follow the following schedule:',
          'Monday - Friday: 09:30 AM to 06:60 PM (Lunch break 01:00 PM to 02:00 PM)',
          'Remote Work Employees are required accurately record their attendance by using the following method:',
        ],
      },
      {
        heading: 'Remote Work',
        body: [
          'The employee must log in to the employee portal of the company and shall record their location, check-in, and check-out timing.',
          'Failure to comply with the attendance requirements may result in the following consequences:',
          'The Employee who fails to record the check-in and check-out timing on the employee portal will be marked as absent.',
          'i. The Employee shall adhere to the following rules while working remotely:',
          "The Employee shall establish an appropriate work environment within his or her workplace. The Company will not be responsible for costs associated with the setup of the Employee's workplace, such as remodelling, furniture, lighting, repairs, or modifications, to the workplace.",
          'Employees approved for Remote Work are expected to maintain normal productivity and performance. They must not carry out work for anyone other than the Company nor without prior permission, undertake non-work-related activities during their working hours.',
          'Employees shall liaise with their Project Manager about their patterns of work and schedule and will be responsible for keeping their Project Manager and team informed about the status of their work. The employees must work with their Project Manager to accommodate themselves for meetings or training as required by their role.',
          "m. Company's Code of Conduct and all other respective employment policies and practices apply to the Employee while working, irrespective of work location or schedule arrangement.",
          'n. The Employee shall restrain from accessing or using Company confidential information while working from a public or crowded place.',
          'o. The Employees are prohibited from taking the printouts and storing confidential information while working remotely unless specifically allowed in writing by the Project Manager.',
          'p. The Employees shall remain available for the conference call and will maintain satisfactory performance standards.',
          'q. The Employee requires to have an internet connection that is adequate for their assigned job. The cost of the internet will be incurred by the Employee itself.',
          'r. Adhere to rest break and attendance schedule mentioned under this handbook or agreed upon with their Project Manager and compliance with the central and state laws.',
          's. Apart from the above, the Employee working remotely shall adhere to the following rules:',
          'Before meeting any clients/vendors, the Employee shall inform them in advance Supervisor. Employee shall be in formal dress while in a video conference when on duty.',
        ],
      },
      {
        heading: 'Travel',
        body: [
          "Company reimburses employees for all necessary and appropriate transportation and travel-related costs incurred with the Company's prior approval.",
          'Reimbursement requests must be submitted within 30 (thirty) days of qualifying expense.',
          "All expenses must be incurred by the employee and be solely in connection with Company's business to be reimbursable. The Company may disallow any business expense that does not have the receipt or follow the guidelines under this handbook, or instructions given at the time of approval of such travel.",
        ],
      },
    ],
  },
  {
    id: 'safety',
    title: 'Safety Policies',
    shortTitle: 'Safety',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Safety Policies to be followed by employees. The Policy details the terms and conditions related to Ethics & Integrity to be followed while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Safety',
        body: [
          'We thrive to provide a safe working place to the employees of the Company. All employees are required to maintain a safe workplace and adhere to all safety guidelines and policies of the Company.',
          'You must take part in any programs or training in relation to workplace safety, as reasonably required or directed by us.',
          'You must always use/wear requisite safety equipment as required and directed by us.',
          'You shall only take up such duties which are safe, and you are authorized and qualified to do so. In case of any doubt, you shall immediately contact your supervisor/manager and seek advice.',
          'You must notify us of any injury or other matters which may increase the risk to the safety of you or any other person or property at our workplace.',
        ],
      },
      {
        heading: 'Emergency Evacuation',
        body: [
          {
            p: 'In case of any emergency evacuation at the workplace, the following guidelines shall be followed:',
          },
          'Always follow the instructions of the person/department who are authorized to take action at the time of emergency.',
          'When you receive the instruction to evacuate the property by an authorized person, do it with all safety precautions and guidelines of such personnel.',
          'Always try to look around and guide the visitors and other staff to way out and inform the person in charge about any persons stranded inside the property.',
          'Do not reinter the property unless you are advised to do so by the person/department in charge at the time of evacuation.',
        ],
      },
    ],
  },
  {
    id: 'privacy-security',
    title: 'Privacy and Security Policy',
    shortTitle: 'Security',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Privacy & Security to be followed by employees. The Policy details the terms and conditions related to Privacy & Security to be ensured while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: '',
        body: [
          'Company is committed to protecting the privacy and security of all personal information and complying with the privacy legislation within each jurisdiction in which We operate.',
          'To meet the regulatory and other obligations, we collect certain Personal Data of Employees and Process it to protect the interests of both the Company and its Employees including the following:',
          'Personal information like date of birth, age, marital status, birthplace, nationality, and mother tongue.',
          'contact information (e.g., name, address, telephone, and email address).',
          'Gender of the Employee.',
          'Caste and religion.',
          'Beneficiary information.',
          'Recruitment and selection information including skills and experience, qualifications, references, CV, and interview and assessment data.',
          'Previous employment records.',
          'Aadhar or other government-issued identity numbers.',
          'Photographs and signed copies.',
          'Emergency contact details.',
          'Access card entry details.',
          'Regulatory information including records of Employee registration with any applicable regulatory authority, regulated status including any criminal record or credit background checks which may be necessary, and any regulatory certificate and references.',
          'Remuneration information including Employee salary/hourly plan/contract pay/fees information as applicable, allowances, overtime, bonus, and commission plans. Other benefits include payment for leave, bank account details, grade, tax information, expense claims, and payment information.',
          'Leave and management information including attendance records, absence records, holiday dates, requests and approvals, and information related to annual leave or other … manager, and Human Resources (HR) communications, performance improvement plans (PIP) and return to work interviews.',
          'Monitoring information (to the extent authorized by applicable laws) including Cd Circuit Television (CCTV) footage, system, building login, and access records, and download and print records.',
          'Call or meeting records, information captured by IT security programs and filters.',
        ],
      },
      {
        heading: 'Employee Data Privacy',
        body: [
          "The work output of the Company's employees, whether in paper records, computer files, or in any other storage format belongs to us, and that work output, and the tools used to generate work output, are always subject to review and monitoring by the Company.",
          'Health information includes information about short- or long-term disabilities or illnesses that the Employee may share with the Company, particularly in relation to any leave of absence the Employee may need to take.',
          'The Company may collect the aforementioned information from the Employee directly; from Employee references; and from other data sources.',
          'We may also collect information from third parties subject to requirements of applicable law.',
          'When required by the law and otherwise reasonable, the Company gives Employees notification of the specific purpose for which it collects their personal information at or before the time of collection.',
          "Company uses the Employee's personal information for internal business purposes, including establishing or managing the employment relationship with Company and including:",
          "To authenticate the Employee's identity.",
          'To determine eligibility for initial employment, including verifying references and qualifications.',
          'To administer pay and benefits.',
          'To process Employee work-related claims including worker compensation and insurance claims.',
          'To establish training and development requirements.',
          'To conduct performance reviews and determine performance requirements.',
          'To assess qualifications for a particular job or task.',
          'To gather evidence for disciplinary action or termination.',
          'To identify a contact point in the event of an emergency.',
          'To comply with applicable labour or other applicable laws.',
          'To ensure Employee safety and confidential information of the Company.',
          'For any other purposes that are reasonably required by Company in connection with the employment with the Company.',
          'Company uses appropriate technical and organizational security measures to protect the security of the Personal Data both online and offline including implementation of access controls, implementation of firewalls, network intrusion detection and use of anti-virus software.',
          'Despite our best effort it is pertinent to note that no system involving the transmission of information via the internet or electronic storage of data is completely secure and we cannot be held responsible for data breaches that occur outside of our reasonable control. We will, however, follow all applicable laws in the event a data breach occurs, including taking reasonable measures to mitigate any harm as well as notifying you of such breaches as soon as possible.',
          'The Employee will have the right to access the Personal Data and to correct, amend, or delete it if is inaccurate or has been processed in violation of our internal Privacy Policy, except when the burden or expense of providing access, correction, amendment, or deletion would be disproportionate to the risks to the privacy, or where the rights of other people would be violated. To exercise any of these rights the Employee can contact the Company at the below at the information provided at the end of this handbook.',
          'If the Personal Data We collect, covered by our internal Privacy Policy, is to be used for any purpose materially different from the purpose described here or disclosed to a third party not acting as our agent, in a manner other than as disclosed here, we will always give the Employee an opportunity to opt-out of this materially different use or disclosure.',
          'We will keep the Employee Personal Data for as long as is needed to carry out the purposes, or as otherwise required by law. Generally, this means We will keep the Personal Data until the end of employment with Us, thereafter a reasonable period necessary to respond to any employment inquiries, deal with legal, tax, accounting, or administrative matters, or provide the Employee with ongoing pensions or other benefits.',
          'Where We have no continuing legitimate business need to process the Personal Data, we will either delete or anonymize it or, if this is not possible (for example the Personal Data has been stored in backup archives), then We will securely store your Personal Data and isolate it from any further processing until deletion is possible.',
        ],
      },
      {
        heading: 'Internet Usage & Cybersecurity',
        body: [
          'The electronic communication system must be utilized exclusively to facilitate the business of the Company. Employees are cautioned against using the internet for matters of personal gain and entertainment.',
          "Logging into any of the Company's accounts from personal devices such as mobile phones, tablets, or laptops, can put our Company's data at risk. We do not recommend accessing any Company's data from personal devices. If so, is inevitable, that employees are obligated to keep their devices safe, with proper security protection.",
          'We recommend all Employees follow the following practices:',
          "Keep all electronic devices' passwords secured and protected with the latest security features.",
          "Only log in to the Company's account using safe and secure networks.",
          'Upgrade antivirus software regularly on the devices.',
          "Don't leave any devices unprotected or exposed.",
          'Emails can carry scams and malware. If the Employee is not sure if the email received or any data is safe, they can always contact Our IT specialist for advice, using the following details: hr@gennextplm.com.',
          'To protect the data of the Company, all employees shall:',
          'Always make sure the emails are from valid email IDs within the organization or from a reliable source.',
          'Be careful about inconsistencies and clickbait titles like offering prices, advice, surprise, etc. Abstain from opening or clicking any links or attachments when it is not from within the Company or a reliable source.',
          'Use passwords with upper case, lower case, numbers, and symbols. Do not exchange credentials when not requested or approved by the supervisor.',
          'The Employee shall avoid transferring any personal data including customer and employee confidential data and shall adhere to all applicable personal data protection laws while dealing with it.',
          'These cybersecurity guidelines and procedures have to be strictly followed even when working remotely. In case of intentional or repeated breaches, that are harmful to the Company, the Company will take serious action including termination of the Employment.',
        ],
      },
      {
        heading: 'Confidentiality',
        body: [
          'During employment, Employee will have access to information (whether or not recorded in writing or on computer disk or tape) which the Company treats as confidential, or which has the necessary quality of confidentiality.',
          'Further, the Employee understands that the Company from time to time has in its possession information that is claimed by others to be proprietary and which the Company has agreed to keep confidential.',
          "Access to proprietary information will be limited to those needing to know. The employee is required to maintain the confidentiality of Company information even if they leave the Company's employment.",
          'd. Our clients and other stakeholders rely on us to maintain accurate and complete records and accounts. Employee shall throughout the employment handle the information with integrity and responsibility. All Employees have an obligation to know and comply with all currently applicable record retention policies and procedures. This includes how data is shared, stored, and retrieved, and the circumstances under which it may be disposed of.',
        ],
      },
      {
        heading: 'Insider Information',
        body: [
          'The Employee understands and agrees that because of the position at the Company and relationships of the Company, owners, executives, and clients that the Employee may learn certain information that constitutes "insider information" for the Securities and Exchange Board of India ("SEBI") and securities laws and regulatory purpose.',
          'The Employees shall never disclose any such insider information to anyone, and not to use such insider information to trade in securities, or to attempt in any way to profit from any such insider information.',
          'If required, the Employees shall execute specific agreements or other documents as requested by the Company in connection with this. Employees of the Company may be subject to criminal and civil liability for engaging in transactions involving insider information. Further, such activity may subject the Company to substantial penalties. The Company considers violations of its insider information policy to be grounds for immediate termination of employment.',
        ],
      },
    ],
  },
  {
    id: 'miscellaneous',
    title: 'Miscellaneous Policy',
    shortTitle: 'Miscellaneous',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [{ p: 'This policy defines the Miscellaneous Policy to be followed by employees.' }],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Harassment & Discrimination',
        body: [
          {
            p: 'The Company prohibits discrimination or harassment in any form including verbal, physical, and visual form, and has a zero-tolerance policy against any kind of harassment in a work-related situation based on sex, race, colour, caste, religion, ethnicity, nationality, age, physical or mental disability, or any other category protected under applicable state and central laws. If any employee believes that he/she has been bullied, harassed, or discriminated against, such Employee shall immediately report the incident to their supervisor, or the HR team of the Company. Similarly, the supervisors and managers shall on knowing such an incident report it to the HR team. HR team shall take prompt action on such complaints and take appropriate action.',
          },
        ],
      },
      {
        heading: 'Drugs & Alcohol',
        body: [
          "We thrive to protect the health and safety of every person in the Company. Drug and alcohol use can affect a person's ability to work safely. It creates a risk to workers and hampers the work atmosphere.",
          'Whenever the Employees are working, are operating any Company assets, are present on the Company premises, or conducting Company-related work offsite, they are prohibited from:',
          'Using, possessing, buying, selling, manufacturing, or dispensing, an illegal drug',
          'Being under the influence of alcohol, or an illegal drug.',
          'possessing or consuming alcohol.',
          "An employee who is taking a prescription drug is required to present a statement from the prescribing physician that the drug will not impair the Employee's work performance or safety.",
          'The Employee who tests positive, or otherwise violates this handbook, will be subject to disciplinary action including immediate termination from the employment.',
        ],
      },
      {
        heading: 'Properties',
        body: [
          "The Company may entrust the Employee with a wide range of valuable assets to help work on the Company's behalf.",
          'Each Employee is responsible for the property acquisition, use, maintenance, and disposal of Company assets, including materials, equipment, tools, tangible properties, information, data, intellectual property, etc.',
          "Mobile phones brought to work must be kept on silent or vibration mode in the workplace. Personal mobile usage permission may be taken away if it is found that the device usage is disruptive or reduces the employees' productivity or attention at work.",
        ],
      },
    ],
  },
  {
    id: 'annual-leave',
    title: 'Annual Leave Policy',
    shortTitle: 'Annual Leaves',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the entitled leaves and its category for employees. This policy will help an employee to categorically apply the leaves and manage the loss of pay against the annual leaves. These leaves are additional to National Holidays declared as per GenNext PLM website.',
          },
        ],
      },
      {
        heading: 'Applicability',
        body: [
          {
            p: 'Employees who are fulltime working with GenNext PLM. Not application for employees who are in probation period and or Trainees.',
          },
        ],
      },
      {
        heading: 'Categories',
        body: [{ table: { columns: ['Casual Leave', 'Sick Leave'], rows: [['18', '5']] } }],
      },
      {
        heading: 'General Leave',
        body: [
          'In case the employee needs some casual leave, he/she can submit an advance request letter of 3 days to the Project Manager and HR. In case of an emergency, the employee shall inform the Project Manager and HR as soon as possible.',
          'All the leave requests must be approved by Company which reserves the right to approve or deny any requests unless otherwise such leaves are sanctioned under the applicable laws.',
          'If any employee is found to be engaged in other employment or consulting outside of the Company during the leave, the employee may be considered to have voluntarily resigned from employment with the Company.',
        ],
      },
      {
        heading: 'Annual Leave',
        body: [
          'Employees are entitled to 18 days of Casual Leave and 5 days of Sick Leave per calendar year, which will be credited at the beginning of the year to all employees.',
          'The annual leave must be approved in advance by the Project Manager and HR. The employees who are wishing to take annual leave shall submit such requests to the Project Manager and HR and the Project Manager and HR shall intimate such decision to the HR.',
          "Wherever possible, one month's notice should be given for leave of one week or more.",
          'All employees are encouraged to take annual leave in the same year as it accrued.',
          'The employees are not entitled to encash the remaining annual leaves.',
          'If more leave has been taken than earned at the termination of employment, an appropriate deduction may be made from the final settlement amount.',
        ],
      },
      {
        heading: 'Maternity Leave',
        body: [
          'Company will provide maternity leave to eligible female employees under the Maternity Benefits Act, 1961.',
          'The Company will provide 4 weeks of fully paid leave. Additional unpaid leave may be approved by HR from time to time considering the situation.',
          "The delivery expected employee shall submit a leave request to HR at least 2 months before taking the maternity leave. This request must be accompanied by a recognized medical practitioner's certificate.",
          'The maternity benefits are available for any employee who has worked for more than 80 (eighty) days in the immediately preceding 12 months in the Company.',
        ],
      },
      {
        heading: 'Unpaid Leave',
        body: [
          'In addition to the various leave entitlements described above, you may be permitted to take unpaid leave, considering the genuine reason, and this is subject to our approval.',
        ],
      },
      {
        heading: 'Deductions',
        body: [
          'The Company reserves the right at any time during your employment, or on termination of employment to deduct from salary any overpayment made and/or money owed to the Company by you. This includes any excess holiday, outstanding loans, advances, and relocation costs.',
        ],
      },
    ],
  },
  {
    id: 'project-allowance',
    title: 'Project Allowance Policy',
    shortTitle: 'Project Allowance',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Location Allowance provided to employees who are deputed for implementation or support services at Customer location. The allowance is designed to help employees manage additional expenses incurred during their deployment at onsite locations, such as accommodation, meals, and local travel.',
          },
        ],
      },
      {
        heading: 'Applicability',
        body: [
          {
            p: 'Employees who are deputed at customer location sites or project locations for implementation or support services.',
          },
        ],
      },
      {
        heading: 'Categories',
        body: [
          {
            table: {
              columns: ['Metro Cities', 'Non Metro Cities'],
              rows: [
                [
                  '• Delhi\n• Mumbai\n• Kolkata\n• Chennai\n• Bengaluru\n• Hyderabad\n• Pune\n• Ahmedabad',
                  '• Other than Metro Cities',
                ],
              ],
            },
          },
        ],
      },
      {
        heading: 'Permitted Expenses',
        body: [
          { table: { columns: [], rows: [['INR 9,000, per Month', 'INR 7,500, per Month']] } },
        ],
      },
      {
        heading: 'Coverage & Conditions',
        body: [
          { p: '1. The Location Allowance is comprehensive and intended to cover:' },
          { sub: 'Accommodation expenses.' },
          { sub: 'Meals and food expenses.' },
          { sub: "Local transport within the site's location." },
          {
            p: '2. No additional reimbursements will be provided by the organization for these expenses once the allowance is granted.',
          },
          {
            p: '3. Employees are required to arrange their stay and manage expenses using the allowance provided.',
          },
          {
            p: '4. Employees partially deputed at the site will receive the allowance pro-rated based on the number of days spent onsite.',
          },
          { p: '5. Employees must submit:' },
          { sub: 'A time sheet with their attendance.' },
          {
            sub: 'A detailed record of the number of days spent onsite during the month for verification and processing of the allowance.',
          },
        ],
      },
      {
        heading: 'Payment & Tax Implications',
        body: [
          { p: '1. The Location Allowance will be disbursed monthly, based on the verified:' },
          { sub: 'Time sheet.' },
          { sub: 'Site attendance records.' },
          {
            p: "2. The allowance will be treated as part of the employee's annual income and will be taxable under government regulations.",
          },
          {
            p: "3. The allowance will be reflected in the employee's salary slip, and employees are encouraged to plan their finances accordingly.",
          },
        ],
      },
    ],
  },
  {
    id: 'acknowledgement',
    title: 'Acknowledgement',
    shortTitle: 'Acknowledgement',
    effectiveFrom: EFFECTIVE,
    sections: [
      {
        heading: 'Purpose',
        body: [
          {
            p: 'This policy defines the Acknowledgement to be followed by employees. The Policy details the terms and conditions related to Ethics & Integrity to be followed while working at GenNext PLM.',
          },
        ],
      },
      { heading: 'Applicability', body: [FULL_TIME] },
      {
        heading: 'Employee Information',
        body: [
          {
            p: 'It is essential that you keep your supervisor/manager and HR Department informed of any changes in important personal information. Your present address and phone number are essential for many purposes, including mailings from the Company. It is your responsibility to inform the Company in writing of any changes in your personal information.',
          },
        ],
      },
      {
        heading: 'Further Information',
        body: [
          {
            p: 'For any queries or further information about this handbook, you can contact hr@gennextplm.com.',
          },
        ],
      },
      {
        heading: 'Acknowledgement',
        body: [
          { p: 'By acknowledging this section:' },
          'I acknowledge that I have reviewed the above-listed policies and guidelines of the Company and understand my responsibilities.',
          'I agree to report any actual or potential situation or incident that may be contrary to the above policies as soon as I become aware of it.',
          'I agree to abide by the policies, and I understand that my failure to follow the policies may result in disciplinary action, up to and including dismissal.',
        ],
      },
    ],
  },
];
