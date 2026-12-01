package com.garuda.nms.site.exception;

import com.garuda.nms.auth.dto.response.ApiResponseDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(basePackages = "com.garuda.nms.site")
public class SiteExceptionHandler {

    @ExceptionHandler(SiteNotFoundException.class)
    public ResponseEntity<ApiResponseDto<Void>> handleSiteNotFoundException(SiteNotFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ApiResponseDto.<Void>builder()
                        .success(false)
                        .message(ex.getMessage())
                        .data(null)
                        .build());
    }

    @ExceptionHandler(DuplicateSiteException.class)
    public ResponseEntity<ApiResponseDto<Void>> handleDuplicateSiteException(DuplicateSiteException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiResponseDto.<Void>builder()
                        .success(false)
                        .message(ex.getMessage())
                        .data(null)
                        .build());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponseDto<Void>> handleGenericException(Exception ex) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponseDto.<Void>builder()
                        .success(false)
                        .message("An unexpected error occurred in Sites Module: " + ex.getMessage())
                        .data(null)
                        .build());
    }
}