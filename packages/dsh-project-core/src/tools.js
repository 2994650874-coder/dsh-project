/**
 * Model-facing project tools.
 *
 * These are plain tool definitions — the shape `ctx.tools.register()` validates
 * (`{ name, description, parameters, output: { schema, render }, execute }`) —
 * because a third-party plugin cannot import `@deepseek-ai/dsh-tools` to call
 * `defineTool`. Argument validation is therefore done here, before `execute`
 * touches the registry.
 *
 * The model can list project definitions and update inline project instructions.
 */

/** Raised for model arguments that fail local validation. */
export class ToolArgumentError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ToolArgumentError'
  }
}

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {string}
 */
function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ToolArgumentError(`'${field}' must be a non-empty string`)
  }
  return value.trim()
}

/** Build the model-facing tools bound to the project registry. */
export function createProjectTools(registry) {
  return [
    {
      name: 'project_list',
      description:
        'List project names, ids and roots. Optionally include the configured inline project instructions.'
        + ' To learn the current project, use the existing runtime context.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          includeInstructions: {
            type: 'boolean',
            description: 'Include each project’s inline instructions. Omit to list names, ids and roots only.',
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['projects'],
          properties: {
            projects: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'roots'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  roots: {
                    type: 'array',
                    items: {
                      type: 'object',
                      additionalProperties: false,
                      required: ['path', 'role'],
                      properties: {
                        path: { type: 'string' },
                        role: { type: 'string', enum: ['primary', 'secondary'] },
                      },
                    },
                  },
                  instructions: { type: 'string' },
                },
              },
            },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: value.projects.length === 0
            ? 'No projects are defined.'
            : JSON.stringify(value.projects, null, 2),
        }],
      },
      execute(args) {
        const includeInstructions = args?.includeInstructions === true
        const projects = registry.list().map(project => ({
          id: project.id,
          name: project.name,
          roots: project.roots.map(({ path, role }) => ({ path, role })),
          ...(includeInstructions ? { instructions: JSON.stringify(registry.getProjectInstructions(project.id).sections) } : {}),
        }))
        return Promise.resolve({ projects })
      },
    },
    {
      name: 'project_set_instructions',
      description: 'Edit one confirmed project instruction section only on explicit user request. '
        + 'Use preference for 协作偏好 or 协作方式, direction for 项目方向, prohibition for 禁止行为. '
        + 'Append by default. Replace only when explicitly requested. These are project instructions after AGENTS.md.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId', 'section', 'instructions'],
        properties: {
          projectId: { type: 'string', description: 'Project to update.' },
          section: { type: 'string', enum: ['preference', 'direction', 'prohibition'] },
          operation: { type: 'string', enum: ['append', 'replace'] },
          instructions: { type: 'string', description: 'Text for this section only. Empty text with replace clears the section.' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['projectId', 'section', 'instructions'],
          properties: {
            projectId: { type: 'string' },
            section: { type: 'string' },
            instructions: { type: 'string' },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: `Project ${value.projectId} · ${value.section}\n${value.instructions}`,
        }],
      },
      async execute(args) {
        const projectId = requireString(args?.projectId, 'projectId')
        if (typeof args?.instructions !== 'string') {
          throw new ToolArgumentError("'instructions' must be a string")
        }
        const sections = await registry.editProjectInstructions(projectId, {
          section: args.section, operation: args.operation ?? 'append', instructions: args.instructions,
        })
        return { projectId, section: args.section, instructions: sections[args.section] }
      },
    },
  ]
}
