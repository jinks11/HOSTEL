
## REFER TO /documents/group a specification doument.pdf
## TAKE NOTE: we are only focused on the website not the mobile app.

Gladtidings Software Limited
Hostel Management System
Specification Document (Partial Draft)
1. Background & Vision
1.1 Background
As student populations grow, the demand for off-campus student
accommodation is increasing especially near institutions like the University
of Zambia. However, many landlords who manage multiple hostels still rely
on manual processes for room allocation, rent collection, and
communication with tenants. These outdated methods cause
inefficiencies, data inconsistency, lost revenue, and poor tenant
experiences.
This project was initiated by a supervisor who intends to become a private
landlord owning student hostels. The goal is to develop a functional
prototype of a web and mobile Hostel Management System that could
later be scaled for real-world deployment.
1.2 Problem Statement
Currently, there is no centralized platform for efficiently managing
privately-owned hostels across multiple locations. Manual record-keeping
leads to:
• Room double-bookings or under-utilization
• Delayed rent tracking and collection
• Limited visibility into tenant needs and maintenance issues
• Poor communication between landlord, admins, and students
This creates operational stress for the landlord and dissatisfaction for
tenants.
1.3 Purpose
This specification document outlines the functional and non-functional
requirements of the Hostel Management System. It aims to guide the
system’s design, development, testing, and deployment. It will ensure that
all stakeholders especially the landlord (client/supervisor) clearly
understand the system’s goals, capabilities, and constraints.
1.4 Vision
We envision a responsive and secure platform that provides:
• A web-based dashboard for the landlord and admins
• A mobile-friendly student app for tenants
• Modules for digital contracts, rent payments, bedspace tracking, and
damage reports
• Real-time notifications and system-wide communication tools
• Scalable infrastructure to support hostels across multiple locations
This will empower the future landlord to run their hostels efficiently,
maximize occupancy, reduce administrative workload, and improve tenant
satisfaction.
1.5 Stakeholders
Stakeholder Role/Interest
Super_Admin
(Landlord/Supervisor)
Future owner of the hostels; acts as project
client and main decision-maker
Stakeholder Role/Interest
Admin Assigned by the landlord to help manage
bookings, issues, and tenant operations
Student (Tenant) End-user seeking convenient and affordable
accommodation
Development Team Responsible for designing, building, and
testing the system
Maintenance Staff Act on damage reports; may receive
notifications or task assignments.
Legal Advisors Ensure contracts are compliant with
housing laws and tenant rights.
Payment Gateway Providers
Government and Regulatory
Bodies
Ensure that the hostels are safe for the
students
1.6 Context Diagram & Context Introduction
Context Introduction
The Hostel Management System will consist of:
• A backend server and centralized database
• A web interface for Super_Admin (Landlord) and Admins
• A mobile app for Students (Android-first, but web accessible)
• Integration with mobile money APIs, email/SMS for payments and
alerts
2. Business Goals (Why?)
Goal ID Business Goal
BG1 Maximize bedspace occupancy through effective marketing and
real-time visibility
BG2 Enable seamless, traceable rent collection using integrated
mobile payments
BG3 Resolve maintenance issues faster via online damage reports
BG4 Ensure legally binding contracts can be signed, tracked, and
renewed digitally
BG5 Allow administrators to support hostel operations efficiently
without duplication
BG6 Support group applications and smooth roommate assignments
with notifications
BG7 Keep tenants informed via real-time alerts for rent, maintenance,
and changes
3. Requirements
3.1 Functional Requirements
Req ID Requirement
FR1 The Super_Admin shall be able to create, read, update, and delete
hostel block records, including block name, number of rooms, and
associated images.
FR2 The Super_Admin shall manage bedspaces by adding availability,
tracking occupancy status, and identifying which student occupies
each bedspace.
FR3 The system shall generate financial reports for the Super_Admin,
detailing which tenants have paid rent and which are overdue.
FR4 The Super_Admin shall receive and view damage reports submitted
by tenants, including descriptions and status updates.
FR5 The Super_Admin shall send system notifications to tenants
regarding maintenance schedules, inspections, and roommate
changes.
FR6 The Super_Admin shall create, edit, and manage digital contracts
with tenants, including signing, renewal, and modification of terms
FR7 Students shall be able to enter and update personal profile
information, including name, date of birth, university, email, and
address.
FR8 Students shall be able to digitally sign a contract and specify the
intended duration of their stay.
FR9 Students shall view available hostel blocks and apply filters based on
location to find suitable accommodation.
FR10 Students shall submit applications for bedspaces in specific hostel
blocks.
FR11 Students shall make rental payments through the system and view
payment history.
FR12 Students shall submit damage reports describing issues in their
rooms.
FR13 Students shall submit damage reports describing issues in their
rooms.
FR14 Students shall receive system notifications regarding rent due dates,
roommate changes, and inspection schedules.
FR15 Students shall view the contract they signed, including terms and
duration
FR16 The Admin shall view real-time room occupancy and vacancy status
across hostel blocks.
FR17 The Admin shall manage damage reports by marking them as
resolved once maintenance is completed.
FR18 The Admin shall review student applications and liaise with the
Super_Admin to determine approval or rejection.
3.2 Quality Requirements
Category Requirement
QR1. Performance The system shall load pages in under 2 seconds
and support up to 500 concurrent users without
degradation.
QR2. Usability The system shall feature a responsive and
intuitive user interface optimized for both
desktop and mobile devices.
QR3. Security The system shall implement role-based access
control, encrypt data in transit using TLS, and
store passwords securely using bcrypt hashing.
QR4. Reliability The system shall maintain 99.9% uptime, with
nightly backups and a recovery plan in place.
QR4. Scalability The system shall support horizontal scaling to
accommodate additional hostel blocks, users,
and geographic locations.
QR5. Maintainability The system shall be built with a modular
codebase, include clear API documentation, and
maintain ≥80% automated test coverage.
3.3 Constraint Requirement
Label Requirement
CR1. Time Box The Minimum Viable Product (MVP) shall be
delivered within 12 weeks.
CR2. Data Privacy The system shall comply with the Zambia Data
Protection Act, ensuring secure handling of personal
data.
CR3. Team The development team shall consist of 4 developers
4. Requirements Overview
4.1 Use Case Diagram
We have organized the system into two use case packages; this
encourages separation of concerns and helps with clarity and focus.
Figure 1.1 Illustrates the use cases of both the Super_Admin and Admin.
Figure 1.2 Highlights the use cases associated with the student and their
relationship
4.2 Detailed Workflow
Use Case: Apply for Bedspace
This is the workflow when a potential tenant/applicant browses hostel
blocks, selects one and applies for a bedspace.
Extended Use Case: Apply for more than one space
This is an optional flow, triggered only if the applicant chooses to apply for
multiple bedspaces.
Figure 1.3 Activity diagram illustrating the Apply for bed space use case.
4.3 Top Quality Requirements
The most critical non-functional attributes of the system, these are
prioritized based on:
• Stakeholder Expectation
• System goals and context
