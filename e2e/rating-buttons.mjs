// The shared kitchen requirements put “It was fine” between the two original choices.
export const hasRatingChoices = (buttons) => buttons.map((button) => button.label).join('|') === 'Loved it|It was fine|Not for us';

export const ratingButtonsFit = (buttons) => buttons.every(({ width, height, fits }) => width >= 43.5 && height >= 43.5 && fits);

export const readRatingGroups = (ev, selector) => ev(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), (group) =>
  Array.from(group.querySelectorAll('button[data-rating]'), (button) => {
    const { top, width, height } = button.getBoundingClientRect();
    return { label: button.getAttribute('aria-label'), top, width, height,
      fits: button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight };
  }))`);
