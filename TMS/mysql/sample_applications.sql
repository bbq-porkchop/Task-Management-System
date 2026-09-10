USE `nodelogin`;

INSERT IGNORE INTO `Application` (
  `App_ID`,
  `App_Acronym`,
  `App_Name`,
  `App_Description`,
  `App_Rnumber`,
  `App_startDate`,
  `App_endDate`,
  `App_permit_Open`,
  `App_permit_toDoList`,
  `App_permit_Doing`,
  `App_permit_Done`
)
VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    'TMS',
    'Task Management System',
    'A system for planning projects, assigning tasks, and tracking their progress.',
    0,
    '2026-09-01',
    '2026-12-31',
    'Project Lead',
    'Project Manager',
    'Developer',
    'Developer'
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'IMS',
    'Inventory Management System',
    'An application for monitoring inventory levels, stock movement, and replenishment.',
    0,
    '2026-10-01',
    '2027-03-31',
    'Project Lead',
    'Project Manager',
    'Developer',
    'Developer'
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    'CSS',
    'Customer Support System',
    'A platform for recording customer enquiries and coordinating support tasks.',
    0,
    '2026-11-01',
    '2027-05-31',
    'Project Lead',
    'Project Manager',
    'Developer',
    'Developer'
  );
