import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'NexusHR Enterprise HRMS, Payroll & Attendance API',
      version: '1.0.0',
      description:
        'Multi-tenant enterprise REST API covering 20 HRMS modules: Auth & RBAC, Organization, Employees, Recruitment, Onboarding, Attendance, Shifts, Leave, Payroll, Statutory Compliance, Expenses, Loans, Performance, Documents, Assets, Training, Exit, Reports, Notifications, and Audit Logs.',
    },
    servers: [{ url: '/api', description: 'API Base Path' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./routes/*.js'],
};

const spec = swaggerJsdoc(options);

export function mountSwagger(app) {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec, { explorer: true }));
  app.get('/api/docs.json', (req, res) => res.json(spec));
}
