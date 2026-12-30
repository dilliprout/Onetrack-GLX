package repository

import (
	"context"
	"github.com/jackc/pgx/v5"
)

type ChecklistFile struct {
	ChecklistID string `json:"checklist_id"`
	Name        string `json:"name"`
	ContentType string `json:"content_type"`
	Size        int64  `json:"size"`
	Data        []byte `json:"-"`
}

func (r *DocsRepo) ChecklistFiles(ctx context.Context, bidID string) ([]ChecklistFile, error) {
	rows, err := r.pool.Query(ctx, `SELECT f.checklist_id, f.original_name, f.content_type, octet_length(f.file_data) FROM bid.checklist_files f JOIN bid.bid_checklists c ON c.id=f.checklist_id WHERE c.bid_id=$1`, bidID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []ChecklistFile{}
	for rows.Next() {
		var f ChecklistFile
		if err = rows.Scan(&f.ChecklistID, &f.Name, &f.ContentType, &f.Size); err != nil {
			return nil, err
		}
		result = append(result, f)
	}
	return result, rows.Err()
}

func (r *DocsRepo) SaveChecklistFile(ctx context.Context, bidID, checklistID, name, contentType string, data []byte) error {
	tag, err := r.pool.Exec(ctx, `INSERT INTO bid.checklist_files (checklist_id, original_name, content_type, file_data) SELECT id,$3,$4,$5 FROM bid.bid_checklists WHERE bid_id=$1 AND id=$2 ON CONFLICT (checklist_id) DO UPDATE SET original_name=EXCLUDED.original_name,content_type=EXCLUDED.content_type,file_data=EXCLUDED.file_data,updated_at=now()`, bidID, checklistID, name, contentType, data)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (r *DocsRepo) ChecklistFile(ctx context.Context, bidID, checklistID string) (*ChecklistFile, error) {
	var f ChecklistFile
	err := r.pool.QueryRow(ctx, `SELECT f.checklist_id,f.original_name,f.content_type,f.file_data FROM bid.checklist_files f JOIN bid.bid_checklists c ON c.id=f.checklist_id WHERE c.bid_id=$1 AND c.id=$2`, bidID, checklistID).Scan(&f.ChecklistID, &f.Name, &f.ContentType, &f.Data)
	return &f, err
}

func (r *DocsRepo) DeleteChecklistFile(ctx context.Context, bidID, checklistID string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM bid.checklist_files f USING bid.bid_checklists c WHERE f.checklist_id=c.id AND c.bid_id=$1 AND c.id=$2`, bidID, checklistID)
	return err
}
