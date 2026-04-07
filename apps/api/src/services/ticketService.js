/**
 * Ticket Service
 * Auto-assignment, escalation, and notifications for support tickets
 */

class TicketService {
  constructor(db, notificationService = null) {
    this.db = db;
    this.notificationService = notificationService;
  }

  /**
   * Auto-assign ticket based on category and workload
   */
  async autoAssignTicket(ticketId) {
    return new Promise((resolve, reject) => {
      // Get ticket details
      this.db.get(`SELECT * FROM support_tickets WHERE id = ?`, [ticketId], (err, ticket) => {
        if (err) {
          return reject(err);
        }
        if (!ticket) {
          return reject(new Error('Ticket not found'));
        }

        // Get all super admin users
        this.db.all(`SELECT 
          u.id,
          u.username,
          u.email,
          COUNT(st.id) as open_ticket_count
        FROM users u
        LEFT JOIN support_tickets st ON u.id = st.assigned_to 
          AND st.status IN ('open', 'in_progress')
        WHERE u.role = 'admin'
        GROUP BY u.id
        ORDER BY open_ticket_count ASC
        LIMIT 1`, (err, admins) => {
          if (err) {
            return reject(err);
          }

          if (!admins || admins.length === 0) {
            return resolve(null); // No admins available
          }

          // Assign to admin with least open tickets
          const assignedAdmin = admins[0];

          this.db.run(`UPDATE support_tickets 
            SET assigned_to = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?`,
            [assignedAdmin.id, ticketId],
            (err) => {
              if (err) {
                return reject(err);
              }

              // Notify assigned admin
              if (this.notificationService && assignedAdmin.email) {
                this.notificationService.sendEmail(
                  assignedAdmin.email,
                  `New Ticket Assigned: ${ticket.title}`,
                  `<h2>New Support Ticket Assigned</h2>
                  <p><strong>Ticket:</strong> ${ticket.title}</p>
                  <p><strong>Priority:</strong> ${ticket.priority}</p>
                  <p><strong>Category:</strong> ${ticket.category || 'N/A'}</p>
                  <p><strong>Description:</strong> ${ticket.description || 'N/A'}</p>
                  <p>Please review and respond to this ticket in the Super Admin dashboard.</p>`
                ).catch(err => {
                  console.error(`Failed to send assignment email:`, err);
                });
              }

              resolve(assignedAdmin);
            }
          );
        });
      });
    });
  }

  /**
   * Escalate high-priority tickets
   */
  async escalateTicket(ticketId) {
    return new Promise((resolve, reject) => {
      this.db.get(`SELECT * FROM support_tickets WHERE id = ?`, [ticketId], (err, ticket) => {
        if (err) {
          return reject(err);
        }
        if (!ticket) {
          return reject(new Error('Ticket not found'));
        }

        // Escalate critical tickets immediately
        if (ticket.priority === 'critical' && ticket.status === 'open') {
          // Auto-assign to admin with least tickets
          this.autoAssignTicket(ticketId).then(admin => {
            // Notify all admins about critical ticket
            this.notifyAllAdmins(ticket, 'critical_escalation');
            resolve(admin);
          }).catch(reject);
        } else if (ticket.priority === 'high' && ticket.status === 'open') {
          // Check if ticket has been open for more than 4 hours
          this.db.get(`SELECT 
            (julianday('now') - julianday(created_at)) * 24 as hours_open
          FROM support_tickets WHERE id = ?`, [ticketId], (err, timeData) => {
            if (err) {
              return reject(err);
            }

            if (timeData.hours_open >= 4) {
              // Escalate to critical
              this.db.run(`UPDATE support_tickets 
                SET priority = 'critical', updated_at = CURRENT_TIMESTAMP
                WHERE id = ?`,
                [ticketId],
                (err) => {
                  if (err) {
                    return reject(err);
                  }
                  this.autoAssignTicket(ticketId).then(admin => {
                    this.notifyAllAdmins(ticket, 'escalation');
                    resolve(admin);
                  }).catch(reject);
                }
              );
            } else {
              resolve(null);
            }
          });
        } else {
          resolve(null);
        }
      });
    });
  }

  /**
   * Notify all admins about a ticket
   */
  async notifyAllAdmins(ticket, notificationType = 'new_ticket') {
    if (!this.notificationService) {
      return;
    }

    this.db.all(`SELECT email, username FROM users WHERE role = 'admin'`, 
      async (err, admins) => {
        if (err || !admins || admins.length === 0) {
          return;
        }

        // Get tenant name
        this.db.get(`SELECT name FROM tenants WHERE id = ?`, [ticket.tenant_id],
          (err, tenant) => {
            const tenantName = tenant ? tenant.name : 'Unknown';

            const subject = notificationType === 'critical_escalation'
              ? `[CRITICAL] ${ticket.title}`
              : notificationType === 'escalation'
              ? `[ESCALATED] ${ticket.title}`
              : `New Support Ticket: ${ticket.title}`;

            const message = notificationType === 'critical_escalation'
              ? `<h2>Critical Ticket Escalation</h2>
                 <p><strong>Tenant:</strong> ${tenantName}</p>
                 <p><strong>Ticket:</strong> ${ticket.title}</p>
                 <p><strong>Priority:</strong> ${ticket.priority}</p>
                 <p><strong>Description:</strong> ${ticket.description || 'N/A'}</p>
                 <p>This ticket requires immediate attention.</p>`
              : notificationType === 'escalation'
              ? `<h2>Ticket Escalated</h2>
                 <p><strong>Tenant:</strong> ${tenantName}</p>
                 <p><strong>Ticket:</strong> ${ticket.title}</p>
                 <p><strong>Priority:</strong> ${ticket.priority} (escalated)</p>
                 <p><strong>Description:</strong> ${ticket.description || 'N/A'}</p>
                 <p>This ticket has been escalated due to response time.</p>`
              : `<h2>New Support Ticket</h2>
                 <p><strong>Tenant:</strong> ${tenantName}</p>
                 <p><strong>Ticket:</strong> ${ticket.title}</p>
                 <p><strong>Priority:</strong> ${ticket.priority}</p>
                 <p><strong>Category:</strong> ${ticket.category || 'N/A'}</p>
                 <p><strong>Description:</strong> ${ticket.description || 'N/A'}</p>
                 <p>Please review this ticket in the Super Admin dashboard.</p>`;

            admins.forEach(admin => {
              if (admin.email) {
                this.notificationService.sendEmail(admin.email, subject, message)
                  .catch(err => {
                    console.error(`Failed to send notification to ${admin.email}:`, err);
                  });
              }
            });
          }
        );
      }
    );
  }

  /**
   * Notify tenant about ticket update
   */
  async notifyTenant(ticketId, updateType = 'update') {
    if (!this.notificationService) {
      return;
    }

    this.db.get(`SELECT 
      st.*,
      t.name as tenant_name,
      u.email as user_email,
      u.username as user_username
    FROM support_tickets st
    LEFT JOIN tenants t ON st.tenant_id = t.id
    LEFT JOIN users u ON st.user_id = u.id
    WHERE st.id = ?`, [ticketId], (err, ticket) => {
      if (err || !ticket || !ticket.user_email) {
        return;
      }

      const subject = updateType === 'resolved'
        ? `Ticket Resolved: ${ticket.title}`
        : updateType === 'assigned'
        ? `Ticket Assigned: ${ticket.title}`
        : `Ticket Updated: ${ticket.title}`;

      const message = updateType === 'resolved'
        ? `<h2>Your Support Ticket Has Been Resolved</h2>
           <p><strong>Ticket:</strong> ${ticket.title}</p>
           <p><strong>Resolution Notes:</strong> ${ticket.resolution_notes || 'N/A'}</p>
           <p>Thank you for your patience. If you have any further questions, please create a new ticket.</p>`
        : updateType === 'assigned'
        ? `<h2>Your Support Ticket Has Been Assigned</h2>
           <p><strong>Ticket:</strong> ${ticket.title}</p>
           <p>An admin has been assigned to your ticket and will respond shortly.</p>`
        : `<h2>Your Support Ticket Has Been Updated</h2>
           <p><strong>Ticket:</strong> ${ticket.title}</p>
           <p><strong>Status:</strong> ${ticket.status}</p>
           <p><strong>Priority:</strong> ${ticket.priority}</p>
           <p>Please check the Super Admin dashboard for more details.</p>`;

      this.notificationService.sendEmail(ticket.user_email, subject, message)
        .catch(err => {
          console.error(`Failed to send notification to tenant:`, err);
        });
    });
  }

  /**
   * Process new ticket (auto-assign and notify)
   */
  async processNewTicket(ticketId) {
    try {
      // Auto-assign based on priority
      const ticket = await new Promise((resolve, reject) => {
        this.db.get(`SELECT * FROM support_tickets WHERE id = ?`, [ticketId], (err, ticket) => {
          if (err) return reject(err);
          resolve(ticket);
        });
      });

      if (ticket.priority === 'critical' || ticket.priority === 'high') {
        await this.autoAssignTicket(ticketId);
        await this.notifyAllAdmins(ticket, 'new_ticket');
      } else {
        // For medium/low priority, just notify admins
        await this.notifyAllAdmins(ticket, 'new_ticket');
      }
    } catch (error) {
      console.error('Error processing new ticket:', error);
    }
  }

  /**
   * Check for tickets that need escalation
   */
  async checkEscalations() {
    return new Promise((resolve, reject) => {
      // Get high-priority tickets open for more than 4 hours
      this.db.all(`SELECT id FROM support_tickets 
        WHERE priority = 'high' 
          AND status = 'open'
          AND (julianday('now') - julianday(created_at)) * 24 >= 4`, 
        async (err, tickets) => {
          if (err) {
            return reject(err);
          }

          for (const ticket of tickets || []) {
            try {
              await this.escalateTicket(ticket.id);
            } catch (error) {
              console.error(`Error escalating ticket ${ticket.id}:`, error);
            }
          }

          resolve(tickets?.length || 0);
        }
      );
    });
  }
}

module.exports = TicketService;
