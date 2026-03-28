/**
 * Approval Workflow System
 * Manages timetable review and approval process
 */

class ApprovalWorkflow {
    constructor() {
        this.workflowStages = [
            { id: 'draft', name: 'Draft', approver: 'scheduler' },
            { id: 'hod_review', name: 'HOD Review', approver: 'hod' },
            { id: 'dean_review', name: 'Dean Review', approver: 'dean' },
            { id: 'final_approval', name: 'Final Approval', approver: 'principal' },
            { id: 'published', name: 'Published', approver: null }
        ];
    }

    /**
     * Create new timetable workflow
     */
    createWorkflow(timetableId, createdBy, department) {
        return {
            timetableId,
            createdBy,
            department,
            currentStage: 'draft',
            stages: this.workflowStages.map(stage => ({
                ...stage,
                status: stage.id === 'draft' ? 'in_progress' : 'pending',
                comments: [],
                timestamp: stage.id === 'draft' ? new Date() : null,
                approver: null
            })),
            history: [{
                action: 'created',
                stage: 'draft',
                by: createdBy,
                timestamp: new Date(),
                comment: 'Timetable created'
            }],
            status: 'active'
        };
    }

    /**
     * Submit timetable for review
     */
    submitForReview(workflow, submittedBy, comments = '') {
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);
        
        if (currentStage.id !== 'draft') {
            throw new Error('Can only submit from draft stage');
        }

        currentStage.status = 'completed';
        currentStage.completedAt = new Date();
        currentStage.approver = submittedBy;

        // Move to next stage
        const nextStageIndex = workflow.stages.findIndex(s => s.id === 'hod_review');
        workflow.stages[nextStageIndex].status = 'in_progress';
        workflow.currentStage = 'hod_review';

        workflow.history.push({
            action: 'submitted',
            stage: 'hod_review',
            by: submittedBy,
            timestamp: new Date(),
            comment: comments || 'Submitted for HOD review'
        });

        return workflow;
    }

    /**
     * Approve current stage
     */
    approveStage(workflow, approver, comments = '') {
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);
        
        if (!currentStage || currentStage.status !== 'in_progress') {
            throw new Error('No active stage to approve');
        }

        currentStage.status = 'completed';
        currentStage.completedAt = new Date();
        currentStage.approver = approver;
        currentStage.comments.push({
            text: comments,
            by: approver,
            timestamp: new Date(),
            type: 'approval'
        });

        // Find next stage
        const currentIndex = workflow.stages.findIndex(s => s.id === workflow.currentStage);
        const nextStage = workflow.stages[currentIndex + 1];

        if (nextStage) {
            workflow.currentStage = nextStage.id;
            nextStage.status = 'in_progress';
            nextStage.timestamp = new Date();
        } else {
            workflow.status = 'completed';
        }

        workflow.history.push({
            action: 'approved',
            stage: currentStage.id,
            by: approver,
            timestamp: new Date(),
            comment: comments
        });

        return workflow;
    }

    /**
     * Reject current stage with feedback
     */
    rejectStage(workflow, rejector, reason, suggestions = []) {
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);
        
        if (!currentStage || currentStage.status !== 'in_progress') {
            throw new Error('No active stage to reject');
        }

        currentStage.status = 'rejected';
        currentStage.completedAt = new Date();
        currentStage.approver = rejector;
        currentStage.comments.push({
            text: reason,
            by: rejector,
            timestamp: new Date(),
            type: 'rejection',
            suggestions
        });

        // Send back to draft for corrections
        const draftStage = workflow.stages.find(s => s.id === 'draft');
        draftStage.status = 'in_progress';
        workflow.currentStage = 'draft';

        workflow.history.push({
            action: 'rejected',
            stage: currentStage.id,
            by: rejector,
            timestamp: new Date(),
            comment: reason,
            suggestions
        });

        return workflow;
    }

    /**
     * Request changes at current stage
     */
    requestChanges(workflow, requester, changes, priority = 'normal') {
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);
        
        currentStage.comments.push({
            text: changes,
            by: requester,
            timestamp: new Date(),
            type: 'change_request',
            priority
        });

        workflow.history.push({
            action: 'change_requested',
            stage: currentStage.id,
            by: requester,
            timestamp: new Date(),
            comment: changes,
            priority
        });

        return workflow;
    }

    /**
     * Get workflow status summary
     */
    getWorkflowStatus(workflow) {
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);
        const completedStages = workflow.stages.filter(s => s.status === 'completed');
        const pendingStages = workflow.stages.filter(s => s.status === 'pending');

        return {
            timetableId: workflow.timetableId,
            status: workflow.status,
            currentStage: {
                id: currentStage?.id,
                name: currentStage?.name,
                approver: currentStage?.approver,
                pendingComments: currentStage?.comments.filter(c => !c.resolved).length || 0
            },
            progress: {
                completed: completedStages.length,
                total: workflow.stages.length,
                percentage: Math.round((completedStages.length / workflow.stages.length) * 100)
            },
            pendingActions: this.getPendingActions(workflow),
            recentActivity: workflow.history.slice(-5),
            canEdit: currentStage?.id === 'draft',
            canApprove: currentStage?.status === 'in_progress'
        };
    }

    /**
     * Get pending actions for workflow
     */
    getPendingActions(workflow) {
        const actions = [];
        const currentStage = workflow.stages.find(s => s.id === workflow.currentStage);

        if (currentStage.status === 'in_progress') {
            actions.push({
                type: 'approval',
                stage: currentStage.id,
                description: `Awaiting approval from ${currentStage.approver || currentStage.name}`
            });
        }

        // Check for unresolved comments
        const unresolvedComments = workflow.stages
            .flatMap(s => s.comments || [])
            .filter(c => !c.resolved && c.type === 'change_request');

        unresolvedComments.forEach(comment => {
            actions.push({
                type: 'change_required',
                description: comment.text,
                priority: comment.priority,
                requestedBy: comment.by
            });
        });

        return actions;
    }

    /**
     * Compare multiple timetable versions
     */
    compareVersions(version1, version2) {
        const differences = {
            added: [],
            removed: [],
            modified: []
        };

        const slots1 = new Map(version1.map(s => [`${s.day}-${s.time}-${s.room}`, s]));
        const slots2 = new Map(version2.map(s => [`${s.day}-${s.time}-${s.room}`, s]));

        // Find added slots
        for (const [key, slot] of slots2) {
            if (!slots1.has(key)) {
                differences.added.push(slot);
            } else {
                const slot1 = slots1.get(key);
                if (JSON.stringify(slot) !== JSON.stringify(slot1)) {
                    differences.modified.push({
                        from: slot1,
                        to: slot
                    });
                }
            }
        }

        // Find removed slots
        for (const [key, slot] of slots1) {
            if (!slots2.has(key)) {
                differences.removed.push(slot);
            }
        }

        return differences;
    }

    /**
     * Generate approval notification
     */
    generateNotification(workflow, event) {
        const notifications = {
            submitted: {
                title: 'Timetable Submitted for Review',
                message: `Timetable ${workflow.timetableId} has been submitted for HOD review`,
                recipients: ['hod']
            },
            approved: {
                title: 'Timetable Approved',
                message: `Timetable ${workflow.timetableId} has been approved at ${event.stage} stage`,
                recipients: ['scheduler', 'next_approver']
            },
            rejected: {
                title: 'Timetable Rejected',
                message: `Timetable ${workflow.timetableId} has been rejected. Reason: ${event.comment}`,
                recipients: ['scheduler']
            },
            change_requested: {
                title: 'Changes Requested',
                message: `Changes requested for timetable ${workflow.timetableId}: ${event.comment}`,
                recipients: ['scheduler']
            }
        };

        return notifications[event.action] || null;
    }

    /**
     * Get all workflows for a department
     */
    getDepartmentWorkflows(allWorkflows, department) {
        return allWorkflows.filter(w => w.department === department);
    }

    /**
     * Get workflows pending user's action
     */
    getPendingWorkflows(allWorkflows, userRole, userId) {
        return allWorkflows.filter(w => {
            const currentStage = w.stages.find(s => s.id === w.currentStage);
            return currentStage.status === 'in_progress' && 
                   (currentStage.approver === userRole || currentStage.approver === userId);
        });
    }
}

module.exports = ApprovalWorkflow;
