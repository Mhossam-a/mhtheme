// The table holds its first columns still with distances from the left. In Arabic the first column is on
// the right, so those columns cover their neighbours and the rows look empty. The same distances are
// set from the right here, and the head follows the rows to the other side.
export function fix_direction(table) {
	if (!table || table.options.direction !== "rtl" || table.mh_direction) return;
	table.mh_direction = true;
	const style = table.style;

	const place = style.setStickyColumnStyle;
	style.setStickyColumnStyle = function () {
		place.call(this);
		for (const column of this.datamanager.getColumns().filter((c) => c.sticky)) {
			this.setStyle(`.dt-cell--col-${column.colIndex}.dt-cell--sticky`, { left: "auto", right: `${column.stickyLeft}px` });
		}
	};

	style.updateStickyTopPositions = function (scrolled) {
		if (!this.datamanager?.getColumns) return;
		for (const column of this.datamanager.getColumns().filter((c) => c.sticky)) {
			const shift = Math.max(0, -scrolled - Math.max(0, column.stickyScrollTrigger || 0));
			for (const cell of table.wrapper.querySelectorAll(`.dt-cell--col-${column.colIndex}.dt-cell--sticky-top`)) {
				cell.style.transform = shift ? `translateX(${-shift}px)` : "";
			}
		}
	};

	style.refreshStickyColumns();
}
