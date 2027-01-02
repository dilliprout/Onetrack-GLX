package handler

import (
	"context"
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/onetrack/backend/internal/bid/domain"
	"github.com/onetrack/backend/internal/platform/response"
)

func mapBGError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, domain.ErrForbidden):
		response.Forbidden(c, err.Error())
	case errors.Is(err, domain.ErrConflict):
		response.Error(c, http.StatusConflict, "CONFLICT", err.Error(), nil)
	case errors.Is(err, domain.ErrValidation):
		response.BadRequest(c, err.Error(), nil)
	case errors.Is(err, pgx.ErrNoRows):
		response.NotFound(c, "Tender not found")
	default:
		log.Printf("bg: %v", err)
		response.InternalError(c, "Could not complete the BG request")
	}
}

func (h *BidHandler) bgAction(c *gin.Context, status int, message string, do func(ctx context.Context, bidID, actorID string, roles []string) (*domain.TenderBGResponse, error)) {
	resp, err := do(c.Request.Context(), c.Param("id"), c.GetString("user_id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, status, message, resp)
}

func (h *BidHandler) ListBGs(c *gin.Context) {
	resp, err := h.svc.ListBGs(c.Request.Context(), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG Analytics retrieved", resp)
}

func (h *BidHandler) GetBGDetails(c *gin.Context) {
	resp, err := h.svc.GetBGDetails(c.Request.Context(), c.Param("id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG details retrieved", resp)
}

func (h *BidHandler) CreateBG(c *gin.Context) {
	var req domain.CreateBGRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.bgAction(c, http.StatusCreated, "Bank Guarantee created", func(ctx context.Context, id, actor string, roles []string) (*domain.TenderBGResponse, error) {
		return h.svc.CreateBG(ctx, id, &req, actor, roles)
	})
}

func (h *BidHandler) UpdateBG(c *gin.Context) {
	var req domain.UpdateBGRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.bgAction(c, http.StatusOK, "Bank Guarantee updated", func(ctx context.Context, id, actor string, roles []string) (*domain.TenderBGResponse, error) {
		return h.svc.UpdateBG(ctx, id, &req, actor, roles)
	})
}

func (h *BidHandler) ExtendBG(c *gin.Context) {
	var req domain.ExtendBGRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.bgAction(c, http.StatusOK, "Bank Guarantee extended", func(ctx context.Context, id, actor string, roles []string) (*domain.TenderBGResponse, error) {
		return h.svc.ExtendBG(ctx, id, &req, actor, roles)
	})
}

func (h *BidHandler) ReleaseBG(c *gin.Context) {
	var req domain.ReleaseBGRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.bgAction(c, http.StatusOK, "Bank Guarantee marked released", func(ctx context.Context, id, actor string, roles []string) (*domain.TenderBGResponse, error) {
		return h.svc.ReleaseBG(ctx, id, &req, actor, roles)
	})
}

func (h *BidHandler) EncashBG(c *gin.Context) {
	var req domain.EncashBGRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	h.bgAction(c, http.StatusOK, "Bank Guarantee marked encashed", func(ctx context.Context, id, actor string, roles []string) (*domain.TenderBGResponse, error) {
		return h.svc.EncashBG(ctx, id, &req, actor, roles)
	})
}

func (h *BidHandler) GetBGEvents(c *gin.Context) {
	events, err := h.svc.GetBGEvents(c.Request.Context(), c.Param("id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG events retrieved", events)
}

func (h *BidHandler) GetBGFixedDeposit(c *gin.Context) {
	fd, err := h.svc.GetBGFixedDeposit(c.Request.Context(), c.Param("id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG Fixed Deposit details retrieved", fd)
}

func (h *BidHandler) UpsertBGFixedDeposit(c *gin.Context) {
	var req domain.UpsertBGFixedDepositRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	fd, err := h.svc.UpsertBGFixedDeposit(c.Request.Context(), c.Param("id"), &req, c.GetString("user_id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG Fixed Deposit details saved", fd)
}

func (h *BidHandler) DeleteBGFixedDeposit(c *gin.Context) {
	if err := h.svc.DeleteBGFixedDeposit(c.Request.Context(), c.Param("id"), c.GetString("user_id"), actorRoles(c)); err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG Fixed Deposit removed", nil)
}

func (h *BidHandler) GetBGNotificationConfig(c *gin.Context) {
	cfg, err := h.svc.GetBGNotificationConfig(c.Request.Context(), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG notification config retrieved", cfg)
}

func (h *BidHandler) UpdateBGNotificationConfig(c *gin.Context) {
	var req domain.UpdateBGNotificationConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	cfg, err := h.svc.UpdateBGNotificationConfig(c.Request.Context(), &req, c.GetString("user_id"), actorRoles(c))
	if err != nil {
		mapBGError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "BG notification config updated", cfg)
}
