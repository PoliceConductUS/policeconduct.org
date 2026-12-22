/**
 * Fails the build when a person has courses but no published training page,
 * which would hide those courses.
 *
 * @param {string} personnelId
 * @param {readonly unknown[]} courses the person's first course, if any
 * @param {ReadonlyMap<string, unknown>} topics the person's published topics
 */
export const requireTrainingPage = (personnelId, courses, topics) => {
  if (courses.length > 0 && !topics.has("training"))
    throw new Error(
      `Personnel ${personnelId} has courses but no published training page.`,
    );
};
